import { NextResponse } from "next/server";
import { withDesktopCors, desktopCorsOptions } from "@/lib/desktop-cors";
import { readSyncRequestBody, bsonDocumentByteLength, shouldRejectSnapshotGrowth, SYNC_SNAPSHOT_TOO_LARGE_MESSAGE, SyncRequestBodyTooLargeError, SYNC_REQUEST_MAX_BYTES, SYNC_REQUEST_WARNING_BYTES } from "@/lib/sync-request-body";
import { ObjectId, type Document } from "mongodb";
import { getDb, getMongoClient } from "@/lib/mongodb";
import { bearerToken, verifySession } from "@/lib/auth";
import { getActiveDevice } from "@/lib/device-sync-auth";
import { accountLicenseDeviceId, getLicenseAccessError } from "@/lib/license-device";
import { isAppendOnlyOperation, isSyncDeviceIdentityMismatch } from "@/lib/sync-policy";
import { canApplyOperation, canAccessHRMSOperation, canAccessBranchOperation, canApproveInvoiceDiscount, canDecideBusinessReturn, restrictOperationForAccess, restrictSnapshotForAccess, type AccessContext } from "@/lib/access-control";
import {
  applyShopOperation,
  createDefaultSnapshot,
  normaliseSnapshot,
  type ShopOperation,
  type ShopSnapshot
} from "@/lib/shop-data";

export const runtime = "nodejs";

type ShopStateRecord = Document & { _id: string; version?: number; snapshot?: unknown };
type ShopEventRecord = Document & { _id: string; type?: string; baseVersion?: number | null; createdAt?: Date; sequence?: number; deviceId?: string; actorUsername?: string; actorRole?: string; side?: string; operation?: ShopOperation };

type SyncSide = "web" | "windows";
type SyncPurpose = "manual" | "automatic" | "passive-upload" | "passive-pull" | "account-save";
type SyncModeDbRecord = Document & {
  _id: string;
  mode?: string;
  ownerSide?: string | null;
  ownerClientId?: string | null;
  lastRunAt?: Date;
};

async function authorized(request: Request) {
  const session = verifySession(bearerToken(request));
  const requestedDeviceId = String(request.headers.get("x-rrr-device-id") || "").trim().slice(0, 120);

  if (session?.storeId) {
    if (requestedDeviceId) {
      // A remote staff JWT may represent Windows only when it was issued for this
      // exact installation and the owner has not revoked that device pairing.
      if (!session.accountId || !ObjectId.isValid(session.sub) || String(session.deviceId || "") !== requestedDeviceId) return null;
      const db = await getDb();
      const actor = await db.collection("users").findOne({
        _id: new ObjectId(session.sub),
        accountId: session.accountId,
        storeId: session.storeId
      });
      if (!actor || actor.active === false || actor.accountBlocked === true) return null;
      const linkFilter = {
        accountId: session.accountId,
        storeId: session.storeId,
        deviceId: requestedDeviceId,
        status: "active",
        revokedAt: { $exists: false }
      };
      const link = await db.collection("device_links").findOne(linkFilter);
      if (!link) return null;
      await db.collection("device_links").updateOne(linkFilter, {
        $set: { lastSeenAt: new Date(), username: String(actor.username || session.username || "") }
      });
      return {
        ...session,
        username: String(actor.username || session.username || "").trim().toLowerCase(),
        deviceId: requestedDeviceId,
        side: "windows" as const,
        clientId: requestedDeviceId
      };
    }

    return {
      ...session,
      username: String(session.username || "").trim().toLowerCase(),
      deviceId: undefined,
      side: "web" as const,
      clientId: accountLicenseDeviceId(String(session.accountId || ""), String(session.storeId))
    };
  }

  const device = await getActiveDevice(request);
  return device ? {
    ...device,
    username: String(device.username || "").trim().toLowerCase(),
    legacyOwner: false,
    side: "windows" as const,
    clientId: String(device.deviceId).slice(0, 120)
  } : null;
}

async function accessForIdentity(identity: Awaited<ReturnType<typeof authorized>>, db: Awaited<ReturnType<typeof getDb>>): Promise<AccessContext | null> {
  if (!identity) return null;
  const subject = "sub" in identity ? String(identity.sub || "") : "";
  if (identity.side === "windows" && !subject) return { privileged: true };
  if (!ObjectId.isValid(subject)) return null;
  const actor = await db.collection("users").findOne({
    _id: new ObjectId(subject),
    accountId: identity.accountId,
    storeId: identity.storeId
  });
  if (!actor || actor.active === false || actor.accountBlocked === true) return null;
  const privileged = Boolean(identity.legacyOwner) || actor.role === "owner" || actor.role === "admin";
  const branchId = String(actor.branchId || "").trim();
  const branchIds = Array.isArray(actor.branchIds) ? actor.branchIds.map(String).filter(Boolean) : (branchId ? [branchId] : []);
  if (!privileged && !branchId && !branchIds.length) return null;
  return { privileged, roleName: String(actor.role || ""), branchId, branchIds, username: String(identity.username || actor.username || "").trim().toLowerCase() };
}

async function enforceSyncPurpose(storeId: string, side: SyncSide, clientId: string, request: Request, fallback: SyncPurpose = "manual") {
  const purposeValue = request.headers.get("x-rrr-sync-purpose") || fallback;
  const purpose = (["manual", "automatic", "passive-upload", "passive-pull", "account-save"] as string[]).includes(purposeValue)
    ? purposeValue as SyncPurpose
    : fallback;
  // Browser-account persistence is separate from transferring a complete
  // snapshot to the paired Windows installation. Only authenticated web
  // sessions may append their own operations through this purpose.
  if (purpose === "account-save") return side === "web" ? null : "حفظ بيانات الحساب عبر المتصفح غير متاح لهذا الجهاز.";
  const record = await (await getDb()).collection<SyncModeDbRecord>("sync_modes").findOne({ _id: storeId });
  const mode = record?.mode || "manual";
  const ownerSide = record?.ownerSide || (mode === "auto-web" ? "web" : mode === "auto-windows" ? "windows" : null);
  const ownerClientId = String(record?.ownerClientId || "");
  const isOwner = side === ownerSide && (clientId === ownerClientId || (side === "web" && ownerSide === "web"));

  if (mode === "manual") {
    // In manual mode the source uploads only after an explicit click.
    // The linked target may passively pull that queued transfer in the background.
    return purpose === "manual" || purpose === "passive-pull"
      ? null
      : "وضع المزامنة الحالي يدوي. استخدم زر التحديث اليدوي.";
  }

  if (purpose === "automatic" && isOwner) return null;
  if ((purpose === "passive-upload" || purpose === "passive-pull") && !isOwner) return null;

  return ownerSide === "web"
    ? "التحديث التلقائي مفعّل من الويب؛ تم إيقاف المزامنة اليدوية والتلقائية من Windows."
    : "التحديث التلقائي مفعّل من Windows؛ تم إيقاف المزامنة اليدوية والتلقائية من الويب.";
}

async function markAutomaticRun(storeId: string, side: SyncSide, clientId: string) {
  await (await getDb()).collection<SyncModeDbRecord>("sync_modes").updateOne(
    side === "web"
      ? { _id: storeId, ownerSide: "web", mode: "auto-web" }
      : { _id: storeId, ownerSide: "windows", ownerClientId: clientId, mode: "auto-windows" },
    { $set: { lastRunAt: new Date() } }
  );
}

async function ensureState(storeId: string, legacyOwner = false) {
  const db = await getDb();
  const states = db.collection<ShopStateRecord>("shop_state");
  const existing = await states.findOne({ _id: storeId });
  if (!existing) {
    const legacy = legacyOwner ? await states.findOne({ _id: "main" }) : null;
    await states.updateOne(
      { _id: storeId },
      { $setOnInsert: {
        version: Number(legacy?.version || 1),
        snapshot: legacy?.snapshot || (legacy ? normaliseSnapshot(legacy) : createDefaultSnapshot()),
        updatedAt: new Date(),
        migratedFromLegacy: Boolean(legacy)
      } },
      { upsert: true }
    );
    if (legacy) {
      await db.collection<ShopEventRecord>("shop_events").updateMany(
        { tenantId: { $exists: false } },
        { $set: { tenantId: storeId } }
      );
    }
  }
  return states;
}


function snapshotHasBusinessData(snapshot: ShopSnapshot) {
  const defaults = createDefaultSnapshot();
  if (snapshot.name !== defaults.name ||
      JSON.stringify(snapshot.branches) !== JSON.stringify(defaults.branches) ||
      JSON.stringify(snapshot.financeAccounts) !== JSON.stringify(defaults.financeAccounts) ||
      JSON.stringify(snapshot.treasuries) !== JSON.stringify(defaults.treasuries) ||
      JSON.stringify(snapshot.systemSettings) !== JSON.stringify(defaults.systemSettings)) return true;
  const arrays = [
    snapshot.categories, snapshot.stockRequests, snapshot.items, snapshot.docs, snapshot.invoiceDrafts,
    snapshot.quotes, snapshot.crmLeads, snapshot.projects, snapshot.projectTasks, snapshot.cashierShifts,
    snapshot.deliveryOrders, snapshot.clothingPromotions, snapshot.capitalMovements, snapshot.approvals,
    snapshot.purchaseOrders, snapshot.journalEntries, snapshot.vouchers, snapshot.ledger, snapshot.checks,
    snapshot.matches, snapshot.stockLog, snapshot.partyLog, snapshot.expenses, snapshot.moves, snapshot.users,
    snapshot.notes, snapshot.sellers, snapshot.businessPartners, snapshot.partnerMovements, snapshot.openedBranches,
    snapshot.counts, snapshot.transactions
  ];
  if (arrays.some(rows => Array.isArray(rows) && rows.length > 0)) return true;
  if (snapshot.parties.length > 2 || snapshot.branches.length > 1) return true;
  if (snapshot.balances.some(value => Number(value || 0) !== 0) ||
      snapshot.week.some(value => Number(value || 0) !== 0) ||
      Number(snapshot.buy || 0) !== 0 || Number(snapshot.exp || 0) !== 0) return true;
  if (Object.values(snapshot.hrms || {}).some(rows => Array.isArray(rows) && rows.length > 0)) return true;
  if (Object.values(snapshot.businessSystems || {}).some(modules =>
    Object.values(modules || {}).some(rows => Array.isArray(rows) && rows.length > 0)
  )) return true;
  return Boolean(snapshot.businessDomainKey || snapshot.businessStoreName || snapshot.businessSpecialization);
}

async function readSnapshot(storeId: string, legacyOwner = false): Promise<ShopSnapshot> {
  const states = await ensureState(storeId, legacyOwner);
  const state = await states.findOne({ _id: storeId });
  const stored = state?.snapshot || state;
  const snapshot = normaliseSnapshot(stored);
  snapshot.version = Number(state?.version || snapshot.version || 1);

  // Preserve quick-entry transactions written by the initial REE prototype
  // before the expanded snapshot format was introduced.
  const storedTransactions = typeof stored === "object" && stored !== null && "transactions" in stored
    ? (stored as { transactions?: unknown }).transactions
    : undefined;
  if (!Array.isArray(storedTransactions) || storedTransactions.length === 0) {
    const legacyEvents = await (await getDb()).collection<ShopEventRecord>("shop_events")
      .find({ tenantId: storeId, type: { $in: ["sale", "purchase", "expense"] } })
      .sort({ createdAt: -1 })
      .limit(60)
      .toArray();
    if (legacyEvents.length) {
      snapshot.transactions = legacyEvents.map((event) => ({
        id: String(event._id),
        type: String(event.type || ""),
        note: String(event.note || ""),
        account: Number(event.account || 0),
        amount: Number(event.amount || 0),
        createdAt: event.createdAt instanceof Date ? event.createdAt.toISOString() : String(event.createdAt || new Date().toISOString())
      }));
    }
  }
  return snapshot;
}

async function getsync(request: Request) {
  try {
    const identity = await authorized(request);
    if (!identity) {
      return NextResponse.json({ error: "انتهت جلسة الدخول أو الحساب غير مرتبط بمحل." }, { status: 401 });
    }

    const storeId = identity.storeId!;
    const db = await getDb();
    const access = await accessForIdentity(identity, db);
    if (!access) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك صلاحية الوصول." }, { status: 403 });
    const licenseError = await getLicenseAccessError(db, identity.side, identity.clientId, { accountId: identity.accountId, storeId: identity.storeId });
    if (licenseError) return NextResponse.json({ error: licenseError, licenseBlocked: true }, { status: 403 });

    const url = new URL(request.url);
    if (url.searchParams.get("audit") === "1") {
      if (!access.privileged) return NextResponse.json({ error: "سجل العمليات متاح للمالك أو المدير فقط." }, { status: 403 });
      const requestedLimit = Math.trunc(Number(url.searchParams.get("limit")) || 100);
      const limit = Math.max(1, Math.min(200, requestedLimit));
      const auditEvents = await db.collection<ShopEventRecord>("shop_events")
        .find({ tenantId: storeId })
        .sort({ sequence: -1, createdAt: -1 })
        .limit(limit)
        .toArray();
      const entries = auditEvents.map((event) => {
        const operation = event.operation;
        const payload = operation?.payload || {};
        const record = [payload.invoice, payload.item, payload.party, payload.quote, payload.expense, payload.check, payload.record, payload.note]
          .find((value) => value && typeof value === "object") as Record<string, unknown> | undefined;
        const type = String(event.type || operation?.type || "operation");
        const action = type === "snapshot.replace" ? "استبدال نسخة البيانات"
          : /(^|[.])(delete|remove|cancel)([.]|$)/i.test(type) ? "حذف أو إلغاء"
          : /(^|[.])(save|create|add|update)([.]|$)/i.test(type) ? "إضافة أو تعديل"
          : type.startsWith("invoice.") ? "عملية فاتورة"
          : "تنفيذ عملية";
        const subject = String(record?.code || record?.n || record?.name || record?.title || payload.recordId || payload.itemId || payload.partyId || action).slice(0, 120);
        return {
          id: String(event._id),
          sequence: Number(event.sequence || 0),
          type,
          action,
          subject,
          actorUsername: String(event.actorUsername || "غير مسجل سابقًا"),
          actorRole: String(event.actorRole || ""),
          source: String(event.side || "—"),
          deviceId: String(event.deviceId || ""),
          createdAt: event.createdAt instanceof Date ? event.createdAt.toISOString() : String(event.createdAt || "")
        };
      });
      return NextResponse.json({ events: entries, serverTime: new Date().toISOString() });
    }

    // A snapshot bootstrap is a read-only, tenant-scoped download. Allow a
    // newly authenticated browser to hydrate its empty local database even when
    // this same web account owns automatic sync; write operations remain gated.
    const isBootstrapRead = url.searchParams.get("bootstrap") === "1" || !url.searchParams.has("since");
    const purposeError = isBootstrapRead
      ? null
      : await enforceSyncPurpose(storeId, identity.side, identity.clientId, request);
    if (purposeError) return NextResponse.json({ error: purposeError, modeBlocked: true }, { status: 409 });
    const states = await ensureState(storeId, identity.legacyOwner);
    const state = await states.findOne({ _id: storeId });
    const cursor = Number(state?.version || 1);
    const resetMarker = await db.collection<{ _id: string; version?: number }>("data_reset_markers").findOne({ _id: storeId });
    const dataResetVersion = Number(resetMarker?.version || 0);

    if (url.searchParams.get("bootstrap") === "1" || !url.searchParams.has("since")) {
      const snapshot = await readSnapshot(storeId, identity.legacyOwner);
      const snapshotSizeBytes = bsonDocumentByteLength(state || { _id: storeId, version: snapshot.version, snapshot });
      const hasCloudActivity = Number(state?.version || 1) > 1 || Boolean(state?.migratedFromLegacy) ||
        snapshotHasBusinessData(snapshot) || Boolean(
          await db.collection<ShopEventRecord>("shop_events").findOne({ tenantId: storeId }, { projection: { _id: 1 } })
        );
      const fullSnapshot = url.searchParams.get("full") === "1";
      if (fullSnapshot && !access.privileged) {
        return NextResponse.json({ error: "استلام النسخة الكاملة متاح للمالك أو المدير فقط." }, { status: 403 });
      }
      const ownerId = String(identity.username || "").trim().toLowerCase();
      const personalSnapshot = { ...snapshot, notes: snapshot.notes.filter((note) => note.ownerId.toLowerCase() === ownerId), contacts: snapshot.contacts.filter((contact) => contact.ownerId.toLowerCase() === ownerId) };
      return NextResponse.json({
        snapshot: restrictSnapshotForAccess(fullSnapshot ? snapshot : personalSnapshot, access),
        cursor,
        dataResetVersion,
        hasCloudActivity,
        ...(access.privileged ? {
          snapshotSizeBytes,
          snapshotWarning: snapshotSizeBytes >= SYNC_REQUEST_WARNING_BYTES,
          snapshotLimitBytes: SYNC_REQUEST_MAX_BYTES
        } : {}),
        serverTime: new Date().toISOString()
      });
    }

    const since = Math.max(0, Number(url.searchParams.get("since")) || 0);
    const events = await (await getDb()).collection<ShopEventRecord>("shop_events")
      .find({ tenantId: storeId, sequence: { $gt: since } })
      .sort({ sequence: 1 })
      .limit(500)
      .toArray();

    const lastSequence = events.length ? Number(events[events.length - 1].sequence || since) : since;
    const expectedCount = Math.min(Math.max(cursor - since, 0), 500);
    const complete = events.length === expectedCount &&
      events.every((event, index) => Number(event.sequence) === since + index + 1);
    const nextCursor = events.length === 500 ? lastSequence : cursor;
    if (request.headers.get("x-rrr-sync-purpose") === "automatic") await markAutomaticRun(storeId, identity.side, identity.clientId);
    const currentSnapshot = await readSnapshot(storeId, identity.legacyOwner);
    const snapshotSizeBytes = bsonDocumentByteLength(state || { _id: storeId, version: currentSnapshot.version, snapshot: currentSnapshot });
    const ownerId = String(identity.username || "").trim().toLowerCase();
    const isOwnPersonalNote = (operation: ShopOperation) => {
      if (operation.type === "note.save") {
        const note = operation.payload?.note && typeof operation.payload.note === "object"
          ? operation.payload.note as Record<string, unknown> : {};
        return String(note.ownerId || "").trim().toLowerCase() === ownerId;
      }
      if(operation.type==="note.delete")return String(operation.payload?.ownerId||"").trim().toLowerCase()===ownerId;
      if(operation.type==="contact.save"){const c=operation.payload?.contact&&typeof operation.payload.contact==="object"?operation.payload.contact as Record<string,unknown>:{};return String(c.ownerId||operation.payload?.ownerId||"").trim().toLowerCase()===ownerId;}
      if(operation.type==="contact.delete"||operation.type==="contacts.import")return String(operation.payload?.ownerId||"").trim().toLowerCase()===ownerId;
      return true;
    };

    return NextResponse.json({
      events: events.map((event) => ({
        id: String(event._id),
        type: String(event.type || ""),
        sequence: Number(event.sequence || 0),
        deviceId: String(event.deviceId || ""),
        operation: event.operation && isOwnPersonalNote(event.operation)
          ? restrictOperationForAccess(currentSnapshot, access, event.operation)
          : null
      })),
      cursor: nextCursor,
      dataResetVersion,
      complete,
      ...(access.privileged ? {
        snapshotSizeBytes,
        snapshotWarning: snapshotSizeBytes >= SYNC_REQUEST_WARNING_BYTES,
        snapshotLimitBytes: SYNC_REQUEST_MAX_BYTES
      } : {}),
      serverTime: new Date().toISOString()
    });
  } catch (error) {
    console.error("[sync] snapshot read failed", error);
    return NextResponse.json({ error: "تعذر إتمام العملية الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}

async function postsync(request: Request) {
  try {
    const identity = await authorized(request);
    if (!identity) {
      return NextResponse.json({ error: "انتهت جلسة الدخول أو الحساب غير مرتبط بمحل." }, { status: 401 });
    }
    const storeId = identity.storeId!;
    const db = await getDb();
    const access = await accessForIdentity(identity, db);
    if (!access) return NextResponse.json({ error: "الحساب غير نشط أو لا يملك صلاحية الوصول." }, { status: 403 });
    const licenseError = await getLicenseAccessError(db, identity.side, identity.clientId, { accountId: identity.accountId, storeId: identity.storeId });
    if (licenseError) return NextResponse.json({ error: licenseError, licenseBlocked: true }, { status: 403 });
    const purposeError = await enforceSyncPurpose(storeId, identity.side, identity.clientId, request);
    if (purposeError) return NextResponse.json({ error: purposeError, modeBlocked: true }, { status: 409 });
    if (request.headers.get("x-rrr-sync-purpose") === "automatic") await markAutomaticRun(storeId, identity.side, identity.clientId);
    let parsedBody: { body: { ops?: ShopOperation[]; deviceId?: string }; byteLength: number };
    try {
      parsedBody = await readSyncRequestBody<{ ops?: ShopOperation[]; deviceId?: string }>(request);
    } catch (error) {
      if (error instanceof SyncRequestBodyTooLargeError) {
        return NextResponse.json(
          { error: "حجم بيانات المزامنة بلغ الحد الأقصى (14 ميجابايت) أو تجاوزه. قسّم البيانات أو أزل المرفقات الكبيرة ثم أعد المحاولة." },
          { status: 413 }
        );
      }
      if (error instanceof SyntaxError || error instanceof TypeError) {
        return NextResponse.json({ error: "صيغة بيانات المزامنة غير صالحة." }, { status: 400 });
      }
      throw error;
    }
    if (parsedBody.byteLength >= SYNC_REQUEST_WARNING_BYTES) {
      console.warn("[sync] large incoming request", {
        bytes: parsedBody.byteLength,
        warningThresholdBytes: SYNC_REQUEST_WARNING_BYTES,
        maxBytes: SYNC_REQUEST_MAX_BYTES
      });
    }
    const parsedSyncBody: unknown = parsedBody.body;
    if (!parsedSyncBody || typeof parsedSyncBody !== "object" || Array.isArray(parsedSyncBody)) {
      return NextResponse.json({ error: "بيانات المزامنة يجب أن تكون كائن JSON صالحًا." }, { status: 400 });
    }
    const body = parsedSyncBody as { mode?: string; snapshot?: Partial<ShopSnapshot>; ops?: ShopOperation[]; deviceId?: string; baseCursor?: number; dataResetVersion?: number; staffUsers?: Array<Record<string, unknown>>; onlyIfEmpty?: boolean };
    const deviceId = String(body.deviceId || identity.deviceId || "unknown-device").slice(0, 120);
    // The web account license ID is not the browser local client ID.
    // Web identity is already authenticated and tenant-scoped by its session;
    // only enforce the installation ID for registered Windows devices.
    if (isSyncDeviceIdentityMismatch(identity.deviceId, deviceId)) {
      return NextResponse.json({ error: "معرّف الجهاز لا يطابق هوية جلسة المزامنة." }, { status: 403 });
    }
    const states = await ensureState(storeId, identity.legacyOwner);

    if (body.mode !== "replace" && Array.isArray(body.ops) && body.ops.length) {
      const resetMarker = await db.collection<{ _id: string; version?: number }>("data_reset_markers").findOne({ _id: storeId });
      if (resetMarker && Number(resetMarker.version || 0) > Number(body.dataResetVersion || 0)) {
        return NextResponse.json({
          error: "تمت استعادة البيانات الافتراضية من جهاز آخر. حدّث بيانات هذا الجهاز قبل رفع العمليات القديمة.",
          resetRequired: true,
          resetVersion: Number(resetMarker.version || 0)
        }, { status: 409 });
      }
    }

    // A deliberate sync is a complete replacement, not an operation merge.
    // Only an owner/admin may replace the tenant snapshot. The state write and
    // old event-log removal commit together, so interrupted transfers never
    // leave a partially replaced database.
    if (body.mode === "replace") {
      if (!access.privileged) return NextResponse.json({ error: "استبدال بيانات المنشأة بالكامل متاح للمالك أو المدير فقط." }, { status: 403 });
      if (body.onlyIfEmpty && identity.side !== "web") return NextResponse.json({ error: "تهيئة بيانات حساب المتصفح متاحة من جلسة الويب فقط." }, { status: 403 });
      const incoming = body.snapshot;
      const snapshotArrays = [
        "balances", "week", "branches", "categories", "stockRequests", "items", "parties",
        "docs", "invoiceDrafts", "quotes", "crmLeads", "projects", "projectTasks",
        "cashierShifts", "deliveryOrders", "clothingPromotions", "capitalMovements",
        "approvals", "purchaseOrders", "financeAccounts", "journalEntries", "treasuries",
        "costCenters", "accountingPeriods", "vouchers", "ledger", "checks", "matches",
        "stockLog", "partyLog", "expenses", "moves", "users", "notes", "sellers",
        "openedBranches", "counts", "transactions"
      ];
      const hrmsArrays = [
        "employees", "attendance", "leaves", "payroll", "loans", "shifts",
        "rewards", "applicants", "evaluations", "contracts"
      ];
      const settings = incoming?.systemSettings;
      const hrms = incoming?.hrms;
      const businessSystems = incoming?.businessSystems;
      const completeSnapshot = Boolean(incoming && typeof incoming === "object" &&
        typeof incoming.name === "string" && Number.isFinite(Number(incoming.version)) &&
        snapshotArrays.every(key => Array.isArray((incoming as Record<string, unknown>)[key])) &&
        businessSystems && typeof businessSystems === "object" && !Array.isArray(businessSystems) &&
        settings && typeof settings === "object" &&
        Array.isArray(settings.roles) && Array.isArray(settings.partnerLists) &&
        Array.isArray(settings.productLists) && Array.isArray(settings.generalTemplates) &&
        Array.isArray(settings.invoiceTemplates) &&
        hrms && typeof hrms === "object" &&
        hrmsArrays.every(key => Array.isArray((hrms as Record<string, unknown>)[key])));
      if (!completeSnapshot) {
        return NextResponse.json({ error: "النسخة المرسلة غير مكتملة أو غير صالحة؛ لم يتم تغيير بيانات المنشأة." }, { status: 400 });
      }
      const normalized = normaliseSnapshot(incoming);
      if (typeof incoming?.businessDomainKey === "string") normalized.businessDomainKey = incoming.businessDomainKey.slice(0, 120);
      if (typeof incoming?.businessDomainName === "string") normalized.businessDomainName = incoming.businessDomainName.trim().slice(0, 120);
      const current = await states.findOne({ _id: storeId });
      const currentVersion = Number(current?.version || 1);
      if (body.onlyIfEmpty) {
        const existingActivity = await db.collection<ShopEventRecord>("shop_events").findOne({ tenantId: storeId }, { projection: { _id: 1 } });
        const existingSnapshot = normaliseSnapshot(current?.snapshot || current);
        if (currentVersion > 1 || current?.migratedFromLegacy || existingActivity || snapshotHasBusinessData(existingSnapshot)) {
          return NextResponse.json({ error: "بيانات الحساب موجودة بالفعل على السحابة؛ لم يتم استبدالها.", alreadyInitialized: true }, { status: 409 });
        }
      }
      const incomingVersion = Number(incoming?.version || 0);
      const baseCursor = Number.isFinite(Number(body.baseCursor)) ? Math.max(0, Number(body.baseCursor)) : incomingVersion;
      const resetMarker = await db.collection<{ _id: string; version?: number }>("data_reset_markers").findOne({ _id: storeId });
      if (resetMarker && (
          body.dataResetVersion === undefined ||
          Number(resetMarker.version || 0) > Number(body.dataResetVersion || 0)
        )) {
        return NextResponse.json({
          error: "تمت استعادة البيانات الافتراضية من جهاز آخر. حدّث هذا الجهاز واستقبل النسخة الجديدة قبل إرسال بياناته.",
          resetRequired: true
        }, { status: 409 });
      }
      if (current && baseCursor < currentVersion) {
        const newerReplacement = await db.collection<ShopEventRecord>("shop_events").findOne({
          tenantId: storeId,
          type: "snapshot.replace",
          sequence: { $gt: baseCursor },
          deviceId: { $ne: deviceId }
        });
        if (newerReplacement) {
          return NextResponse.json({
            error: "تمت استعادة أو استبدال بيانات المنشأة من جهاز آخر. حدّث بيانات هذا الجهاز قبل إرسال نسخة كاملة.",
            resetRequired: true
          }, { status: 409 });
        }
      }
      let preparedStaffUsers: Array<{ id: string; existingId?: ObjectId; update: Record<string, unknown>; unset: Record<string, string> }> | null = null;
      if (body.staffUsers !== undefined) {
        if (identity.side !== "windows" || !Array.isArray(body.staffUsers) || body.staffUsers.length > 5000) {
          return NextResponse.json({ error: "قائمة مستخدمي Windows غير صالحة أو تجاوزت الحد المسموح." }, { status: 400 });
        }
        const staffCollection = db.collection("users");
        const seenIds = new Set<string>();
        const seenUsernames = new Set<string>();
        const seenEmails = new Set<string>();
        preparedStaffUsers = [];
        const staffNow = new Date();
        for (const input of body.staffUsers) {
          const id = String(input.id || "").trim();
          const username = String(input.username || "").trim();
          const role = String(input.role || "").trim();
          const email = String(input.email || "").trim().toLowerCase();
          const salt = String(input.salt || "");
          const passwordHash = String(input.passwordHash || "");
          if (!id || id.length > 120 || username.length < 2 || username.length > 80 || /\s/.test(username) ||
              !role || ["owner", "admin"].includes(role.toLowerCase()) ||
              !/^[a-f0-9]{32,128}$/i.test(salt) || !/^[a-f0-9]{64}$/i.test(passwordHash)) {
            return NextResponse.json({ error: "بيانات أحد مستخدمي Windows غير مكتملة؛ لم يتم استبدال بيانات المنشأة." }, { status: 400 });
          }
          if (seenIds.has(id) || seenUsernames.has(username.toLowerCase()) || (email && seenEmails.has(email))) {
            return NextResponse.json({ error: "توجد حسابات مكررة في قائمة مستخدمي Windows؛ لم يتم استبدال البيانات." }, { status: 409 });
          }
          seenIds.add(id);
          seenUsernames.add(username.toLowerCase());
          if (email) seenEmails.add(email);
          const existing = await staffCollection.findOne({
            accountId: identity.accountId,
            storeId,
            $or: [
              { shopUserId: id },
              ...(ObjectId.isValid(id) ? [{ _id: new ObjectId(id) }] : [])
            ]
          });
          if (!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) ||
              existing?.emailVerified !== true || String(existing.email || "").trim().toLowerCase() !== email) {
            return NextResponse.json({ error: "لا يمكن مزامنة المستخدم " + username + " قبل إضافة بريده الإلكتروني وتأكيده من شاشة المستخدمين." }, { status: 409 });
          }
          if (existing && ["owner", "admin"].includes(String(existing.role || "").trim().toLowerCase())) {
            return NextResponse.json({ error: "لا يمكن استبدال حساب مالك المنشأة أو مدير الموقع بحساب موظف محلي." }, { status: 409 });
          }
          const duplicateConditions: Record<string, unknown>[] = [
            { username },
            { email: username }
          ];
          if (email) duplicateConditions.push({ email });
          const duplicate = await staffCollection.findOne({
            accountId: identity.accountId,
            storeId,
            $or: duplicateConditions,
            ...(existing?._id ? { _id: { $ne: existing._id } } : {})
          });
          if (duplicate) return NextResponse.json({ error: "اسم المستخدم أو البريد " + username + " مرتبط بحساب آخر؛ لم يتم استبدال البيانات." }, { status: 409 });
          if (email) {
            const emailOwner = await staffCollection.findOne({
              $expr: { $eq: [{ $toLower: "$email" }, email] },
              ...(existing?._id ? { _id: { $ne: existing._id } } : {})
            });
            if (emailOwner) return NextResponse.json({ error: "البريد الإلكتروني مرتبط بحساب آخر؛ لا يمكن استخدامه في منشأة أخرى." }, { status: 409 });
          }
          const update: Record<string, unknown> = {
            shopUserId: id,
            accountId: identity.accountId,
            storeId,
            username,
            fullName: String(input.fullName || username).slice(0, 120),
            phone: String(input.phone || ""),
            pages: input.pages && typeof input.pages === "object" && !Array.isArray(input.pages) ? input.pages : {},
            salt,
            passwordHash,
            role,
            branchId: String(input.branchId || "*"),
            branchIds: Array.isArray(input.branchIds) ? Array.from(new Set(input.branchIds.map(String).filter(Boolean))) : [String(input.branchId || "*")],
            ...(String(input.employeeId || "").trim() ? { employeeId: String(input.employeeId).trim() } : {}),
            disabledByEmployeeStatus: input.employeeStatusDisabled === true,
            active: input.active !== false && input.employeeStatusDisabled !== true,
            // A sync payload cannot prove ownership of an email.
            // Preserve verification only for the same previously verified address.
            emailVerified: Boolean(existing?.emailVerified === true && email && String(existing.email || "").trim().toLowerCase() === email),
            updatedAt: staffNow
          };
          const unset: Record<string, string> = {};
          if (email) update.email = email;
          else unset.email = "";
          if (!String(input.employeeId || "").trim()) unset.employeeId = "";
          preparedStaffUsers.push({ id, ...(existing?._id instanceof ObjectId ? { existingId: existing._id } : {}), update, unset });
        }
      }

      const nextVersion = currentVersion + 1;
      normalized.version = nextVersion;
      const nextRecord: Document = { _id: storeId, version: nextVersion, snapshot: normalized, updatedAt: new Date() };
      const nextBytes = bsonDocumentByteLength(nextRecord);
      if (shouldRejectSnapshotGrowth(0, nextBytes)) {
        return NextResponse.json({ error: SYNC_SNAPSHOT_TOO_LARGE_MESSAGE }, { status: 413 });
      }
      const client = await getMongoClient();
      const replacementSession = client.startSession();
      let initializationLostRace = false;
      try {
        await replacementSession.withTransaction(async () => {
          const result = await states.updateOne(
            { _id: storeId, version: currentVersion },
            { $set: { snapshot: normalized, version: nextVersion, updatedAt: new Date() } },
            { session: replacementSession }
          );
          if (result.modifiedCount !== 1) {
            if (body.onlyIfEmpty) { initializationLostRace = true; return; }
            throw new Error("تغيرت البيانات من الطرف الآخر أثناء الاستبدال. أعد طلب المزامنة.");
          }
          if (preparedStaffUsers !== null) {
            const staffCollection = db.collection("users");
            if (preparedStaffUsers.length) {
              await staffCollection.bulkWrite(preparedStaffUsers.map(entry => ({
                updateOne: {
                  filter: entry.existingId ? { _id: entry.existingId, accountId: identity.accountId, storeId } : { accountId: identity.accountId, storeId, shopUserId: entry.id },
                  update: {
                    $set: entry.update,
                    $setOnInsert: { createdAt: new Date() },
                    ...(Object.keys(entry.unset).length ? { $unset: entry.unset } : {})
                  },
                  upsert: true
                }
              })), { session: replacementSession });
            }
            // Absence from one offline device is not a deletion request.
            // Preserve accounts created on every other installation.
          }
          const eventLog = db.collection<ShopEventRecord>("shop_events");
          await eventLog.deleteMany({ tenantId: storeId }, { session: replacementSession });
          await eventLog.insertOne({
            _id: new ObjectId().toHexString(),
            tenantId: storeId,
            type: "snapshot.replace",
            sequence: nextVersion,
            deviceId,
            actorUsername: String(identity.username || ""),
            actorRole: String(access.roleName || (access.privileged ? "مالك/مدير" : "مستخدم")),
            side: identity.side,
            createdAt: new Date()
          }, { session: replacementSession });
        });
      } finally {
        await replacementSession.endSession();
      }
      if (initializationLostRace) {
        return NextResponse.json({ error: "تم حفظ بيانات الحساب من متصفح آخر أثناء التهيئة؛ لم يتم استبدالها.", alreadyInitialized: true }, { status: 409 });
      }
      const storedSize = bsonDocumentByteLength(nextRecord);
      return NextResponse.json({
        ok: true,
        replaced: true,
        snapshot: restrictSnapshotForAccess(normalized, access),
        cursor: nextVersion,
        snapshotSizeBytes: storedSize,
        snapshotWarning: storedSize >= SYNC_REQUEST_WARNING_BYTES,
        snapshotLimitBytes: SYNC_REQUEST_MAX_BYTES,
        serverTime: new Date().toISOString()
      });
    }

    const ops = Array.isArray(body.ops) ? body.ops.slice(0, 100) : [];
    const appliedIds: string[] = [];
    const rejected: Array<{ id: string; reason: string; retryable?: boolean }> = [];
    for (const incomingOperation of ops) {
      const ownerId = String(identity.username || "").trim().toLowerCase();
      const incomingPayload = incomingOperation?.payload || {};
      let operation: ShopOperation = incomingOperation;
      if(incomingOperation?.type==="contact.save"){
        if(!ownerId){rejected.push({id:String(incomingOperation.id||"unknown"),reason:"تعذر تحديد صاحب جهة الاتصال من جلسة الدخول."});continue;}
        const c=incomingPayload.contact&&typeof incomingPayload.contact==="object"?incomingPayload.contact as Record<string,unknown>:{};
        operation={...incomingOperation,payload:{...incomingPayload,ownerId,contact:{...c,ownerId}}};
      }else if(incomingOperation?.type==="contacts.import"){
        if(!ownerId){rejected.push({id:String(incomingOperation.id||"unknown"),reason:"تعذر تحديد صاحب جهات الاتصال من جلسة الدخول."});continue;}
        const contacts: Array<Record<string, unknown>> = Array.isArray(incomingPayload.contacts) ? incomingPayload.contacts.map((row: unknown) => ({ ...(row && typeof row === "object" ? row as Record<string, unknown> : {}), ownerId })) : [];
        operation={...incomingOperation,payload:{...incomingPayload,ownerId,contacts}};
      }else if(incomingOperation?.type==="contact.delete"){
        if(!ownerId){rejected.push({id:String(incomingOperation.id||"unknown"),reason:"تعذر تحديد صاحب جهة الاتصال من جلسة الدخول."});continue;}
        operation={...incomingOperation,payload:{...incomingPayload,ownerId}};
      }else if (incomingOperation?.type === "note.save") {
        if (!ownerId) {
          rejected.push({ id: String(incomingOperation.id || "unknown"), reason: "تعذر تحديد صاحب الملاحظة من جلسة الدخول." });
          continue;
        }
        const note = incomingPayload.note && typeof incomingPayload.note === "object"
          ? incomingPayload.note as Record<string, unknown> : {};
        operation = { ...incomingOperation, payload: { ...incomingPayload, note: { ...note, ownerId } } };
      } else if (incomingOperation?.type === "note.delete") {
        if (!ownerId) {
          rejected.push({ id: String(incomingOperation.id || "unknown"), reason: "تعذر تحديد صاحب الملاحظة من جلسة الدخول." });
          continue;
        }
        operation = { ...incomingOperation, payload: { ...incomingPayload, ownerId } };
      }
      const id = String(operation?.id || "");
      if (!id || id.length > 120 || !String(operation?.type || "")) {
        rejected.push({ id: id || "unknown", reason: "بيانات المزامنة غير صالحة." });
        continue;
      }

      let rejection = "";
      let duplicate = false;

      const client = await getMongoClient();
      const session = client.startSession();

      try {
        await session.withTransaction(async () => {
          const events = db.collection<ShopEventRecord>("shop_events");
          const eventId = storeId + ":" + id;
          const existing = await events.findOne({ _id: eventId, tenantId: storeId }, { session });
          if (existing) {
            duplicate = true;
            return;
          }

          const current = await states.findOne({ _id: storeId }, { session });
          const currentVersion = Number(current?.version || 1);
          const currentSnapshot = normaliseSnapshot(current?.snapshot || current);
          currentSnapshot.version = currentVersion;
          const currentSnapshotBytes = bsonDocumentByteLength(current || { _id: storeId, version: currentVersion, snapshot: currentSnapshot });
          if (!canApplyOperation(currentSnapshot, access, operation)) {
            rejection = "ليس لديك صلاحية تنفيذ هذه العملية. راجع مدير المنشأة لتعديل صلاحيات دورك.";
            return;
          }
          if (operation.type === "invoice.create") {
            const invoice = operation.payload?.invoice && typeof operation.payload.invoice === "object"
              ? operation.payload.invoice as Record<string, unknown> : {};
            if (!canApproveInvoiceDiscount(currentSnapshot, access, invoice)) {
              rejection = "الخصم تجاوز الحد المسموح؛ يلزم اعتماد مدير مخوّل قبل تسجيل الفاتورة.";
              return;
            }
            operation.payload = { ...(operation.payload || {}), invoice: { ...invoice, createdBy: String(identity.username || ""), createdByUserId: String("sub" in identity ? identity.sub || "" : "") } };
          }
          if (operation.type === "quote.save") {
            const quote = operation.payload?.quote && typeof operation.payload.quote === "object"
              ? operation.payload.quote as Record<string, unknown> : {};
            if (!canApproveInvoiceDiscount(currentSnapshot, access, { ...quote, name: "المبيعات" })) {
              rejection = "خصم عرض السعر تجاوز الحد المسموح؛ يلزم حفظه واعتماده من مدير مخوّل.";
              return;
            }
          }
          if (!canAccessHRMSOperation(currentSnapshot, access, operation)) {
            rejection = "لا يمكنك الوصول إلى سجل موارد بشرية خارج الفرع المحدد لحسابك أو صرف مستحقات من خزينة مشتركة.";
            return;
          }
          if (!canAccessBranchOperation(currentSnapshot, access, operation)) {
            rejection = "لا يمكنك تنفيذ هذه العملية على بيانات فرع آخر أو على إعدادات مالية مشتركة.";
            return;
          }
          if (operation.type === "business.record.delete") {
            const payload = operation.payload || {};
            const systemKey = String(payload.systemKey || "");
            const moduleKey = String(payload.moduleKey || "");
            const recordId = String(payload.recordId || "");
            const returnModules: Record<string, string> = {
              pharmacy: "module-07",
              "spare-parts": "module-09",
              "computer-shop": "module-11"
            };
            if (returnModules[systemKey] === moduleKey && recordId) {
              const systems = currentSnapshot.businessSystems;
              const modules = systems && typeof systems === "object"
                ? (systems as Record<string, Record<string, Array<Record<string, unknown>>>>)[systemKey]
                : undefined;
              const stored = modules?.[moduleKey]?.find((row) => String(row.id || "") === recordId);
              const storedFinal = Boolean(stored && ["مقبول", "مرفوض"].includes(String(stored.status || "")));
              if (storedFinal && !canDecideBusinessReturn(access)) {
                rejection = "حذف مرتجع تم اعتماد قراره أو رفضه متاح لمدير مخوّل فقط.";
                return;
              }
            }
          }
          if (operation.type === "business.record.save") {
            const payload = operation.payload || {};
            const systemKey = String(payload.systemKey || "");
            const moduleKey = String(payload.moduleKey || "");
            const input = payload.record && typeof payload.record === "object" ? payload.record as Record<string, unknown> : {};
            const returnModules: Record<string, string> = {
              pharmacy: "module-07",
              "spare-parts": "module-09",
              "computer-shop": "module-11"
            };
            if (returnModules[systemKey] === moduleKey && input.id) {
              const systems = currentSnapshot.businessSystems;
              const modules = systems && typeof systems === "object"
                ? (systems as Record<string, Record<string, Array<Record<string, unknown>>>>)[systemKey]
                : undefined;
              const stored = modules?.[moduleKey]?.find((row) => String(row.id || "") === String(input.id));
              const requestedFinal = ["مقبول", "مرفوض"].includes(String(input.status || ""));
              const storedFinal = Boolean(stored && ["مقبول", "مرفوض"].includes(String(stored.status || "")));
              if (requestedFinal && !stored) {
                rejection = "يجب حفظ المرتجع أولًا قيد المراجعة قبل اعتماد القرار.";
                return;
              }
              if ((requestedFinal || storedFinal) && !canDecideBusinessReturn(access)) {
                rejection = "اعتماد أو رفض المرتجع وتعديل قرار نهائي متاح لمدير مخوّل فقط.";
                return;
              }
            }
          }
          if (operation.type === "item.delete" && !access.privileged) {
            rejection = "الحذف النهائي للصنف يؤثر على كل الفروع؛ يلزم تنفيذه من حساب إدارة مركزي مخوّل.";
            return;
          }
          if (!access.privileged && access.branchId && access.branchId !== "*") {
            let payload = operation.payload || {};
            if (operation.type === "hrms.save" && String(payload.kind || "") === "employees") {
              const incomingEmployee = payload.record && typeof payload.record === "object" ? payload.record as Record<string, unknown> : {};
              operation.payload = { ...payload, record: { ...incomingEmployee, branchId: String(incomingEmployee.branchId || access.branchId) } };
            }
            const nestedBranchTargets: Record<string, string> = {
              "invoice.create": "invoice",
              "invoice.draft.save": "draft",
              "delivery.create": "order",
              "purchaseOrder.save": "purchaseOrder",
              "quote.save": "quote",
              "seller.save": "seller",
              "user.save": "user"
            };
            const nestedTarget = nestedBranchTargets[operation.type];
            if (nestedTarget && payload[nestedTarget] && typeof payload[nestedTarget] === "object") {
              const currentRecord = payload[nestedTarget] as Record<string, unknown>;
              operation.payload = { ...payload, [nestedTarget]: { ...currentRecord, branchId: currentRecord.branchId || access.branchId } };
            } else if (["shift.open", "stock.request", "stock.adjust", "stock.count.start", "stock.count.save", "stock.count.commit"].includes(operation.type)) {
              operation.payload = { ...payload, branchId: payload.branchId || access.branchId };
            }
            payload = operation.payload || {};
            const nested = ["invoice", "draft", "purchaseOrder", "quote", "deliveryOrder", "order", "request", "shift", "seller", "user", "branch", "check", "party"].map((key) => payload[key]).find((value) => value && typeof value === "object" && "branchId" in value) as { branchId?: unknown } | undefined;
            const operationBranch = String(payload.branchId || nested?.branchId || "");
            if (operationBranch && operationBranch !== access.branchId) {
              rejection = "لا يمكنك تنفيذ عملية على فرع غير الفرع المحدد لحسابك.";
              return;
            }
            if (operation.type === "invoice.create" || operation.type === "invoice.draft.save") {
              const targetKey = operation.type === "invoice.create" ? "invoice" : "draft";
              const invoiceRecord = payload[targetKey] && typeof payload[targetKey] === "object"
                ? payload[targetKey] as Record<string, unknown>
                : null;
              const lines = Array.isArray(invoiceRecord?.cart) ? invoiceRecord.cart as Array<Record<string, unknown>> : [];
              if (lines.some((line) => line.branchId && String(line.branchId) !== access.branchId)) {
                rejection = "لا يمكنك تسجيل بند فاتورة في فرع غير الفرع المحدد لحسابك.";
                return;
              }
              if (invoiceRecord?.branchId && String(invoiceRecord.branchId) !== access.branchId) {
                rejection = "لا يمكنك تسجيل فاتورة في فرع غير الفرع المحدد لحسابك.";
                return;
              }
            }
            if (["invoice.cancel", "invoice.replace"].includes(operation.type)) {
              const sourceInvoice = currentSnapshot.docs.find((entry) => entry.id === String(payload.invoiceId || ""));
              if (!sourceInvoice || String(sourceInvoice.branchId || "") !== access.branchId) {
                rejection = "لا يمكنك تعديل أو إلغاء فاتورة خارج الفرع المحدد لحسابك.";
                return;
              }
              if (operation.type === "invoice.replace") {
                const replacement = payload.replacement && typeof payload.replacement === "object"
                  ? payload.replacement as Record<string, unknown>
                  : {};
                const replacementLines = Array.isArray(replacement.cart) ? replacement.cart as Array<Record<string, unknown>> : [];
                if (String(replacement.branchId || "") !== access.branchId ||
                    replacementLines.some((line) => line.branchId && String(line.branchId) !== access.branchId)) {
                  rejection = "لا يمكنك تصحيح فاتورة ببنود تابعة لفرع آخر.";
                  return;
                }
              }
            }
            if (operation.type === "invoice.draft.delete") {
              const sourceDraft = currentSnapshot.invoiceDrafts.find((entry) => entry.id === String(payload.draftId || ""));
              if (!sourceDraft || sourceDraft.branchId !== access.branchId) {
                rejection = "لا يمكنك حذف مسودة فاتورة خارج الفرع المحدد لحسابك.";
                return;
              }
            }
            if (operation.type === "transfer.create") {
              rejection = "تحويل المخزون بين الفروع يتطلب صلاحية إدارة متعددة الفروع.";
              return;
            }
            if (operation.type === "party.save" && payload.party && typeof payload.party === "object") {
              const incomingParty = payload.party as Record<string, unknown>;
              const existingParty = currentSnapshot.parties.find((party) => party.id === String(incomingParty.id || ""));
              if (existingParty?.branchId && existingParty.branchId !== access.branchId) {
                rejection = "لا يمكنك تعديل عميل أو مورد تابع لفرع آخر.";
                return;
              }
              if (incomingParty.branchId && String(incomingParty.branchId) !== access.branchId) {
                rejection = "لا يمكنك إنشاء أو نقل عميل أو مورد إلى فرع آخر.";
                return;
              }
              operation.payload = {
                ...payload,
                party: { ...incomingParty, branchId: existingParty?.branchId || access.branchId }
              };
            }
            if (operation.type === "business.record.save") {
              const incoming = payload.record && typeof payload.record === "object" ? payload.record as Record<string, unknown> : null;
              const systemKey = String(payload.systemKey || "");
              const moduleKey = String(payload.moduleKey || "");
              if (!incoming || !systemKey || !moduleKey) {
                rejection = "بيانات السجل المتخصص غير صحيحة.";
                return;
              }
              const systems = currentSnapshot.businessSystems || {};
              const existingRows = systems[systemKey]?.[moduleKey] || [];
              const existingRecord = existingRows.find((row) => String(row.id || "") === String(incoming.id || ""));
              if (existingRecord && String(existingRecord.branchId || "") !== access.branchId) {
                rejection = "لا يمكن تعديل سجل غير تابع للفرع المحدد أو سجل قديم لم يتم إسناده إلى فرع.";
                return;
              }
              if (incoming.branchId && String(incoming.branchId) !== access.branchId) {
                rejection = "لا يمكنك نقل سجل متخصص إلى فرع آخر.";
                return;
              }
              operation.payload = {
                ...payload,
                record: { ...incoming, branchId: existingRecord?.branchId || access.branchId }
              };
            }
            if (operation.type === "business.record.delete") {
              const systemKey = String(payload.systemKey || "");
              const moduleKey = String(payload.moduleKey || "");
              const recordId = String(payload.recordId || "");
              const systems = currentSnapshot.businessSystems || {};
              const existingRecord = (systems[systemKey]?.[moduleKey] || []).find((row) => String(row.id || "") === recordId);
              if (!existingRecord || String(existingRecord.branchId || "") !== access.branchId) {
                rejection = "لا يمكن حذف سجل متخصص غير تابع للفرع المحدد.";
                return;
              }
              operation.payload = { ...payload, branchId: access.branchId };
            }
            if (operation.type === "quote.delete" || operation.type === "quote.converted" || operation.type === "quote.convert") {
              const quote = currentSnapshot.quotes.find((entry) => entry.id === String(payload.quoteId || ""));
              if (!quote || quote.branchId !== access.branchId) {
                rejection = "لا يمكنك تعديل عرض سعر تابع لفرع آخر.";
                return;
              }
              operation.payload = { ...payload, branchId: access.branchId };
            }
            if (operation.type === "quote.save") {
              const quote = payload.quote && typeof payload.quote === "object" ? payload.quote as Record<string, unknown> : {};
              const lines = Array.isArray(quote.cart) ? quote.cart as Array<Record<string, unknown>> : [];
              if (String(quote.branchId || "") !== access.branchId || lines.some((line) => line.branchId && String(line.branchId) !== access.branchId)) {
                rejection = "لا يمكنك حفظ عرض سعر أو بند تابع لفرع آخر.";
                return;
              }
            }
            if (operation.type === "party.toggle") {
              const party = currentSnapshot.parties.find((entry) => entry.id === String(payload.partyId || ""));
              if (!party || String(party.branchId || "") !== access.branchId) {
                rejection = "لا يمكنك إيقاف أو تفعيل عميل أو مورد خارج الفرع المحدد.";
                return;
              }
            }
            if (operation.type === "seller.toggle") {
              const seller = currentSnapshot.sellers.find((entry) => entry.id === String(payload.sellerId || ""));
              if (!seller || String(seller.branchId || "") !== access.branchId) {
                rejection = "لا يمكنك إيقاف أو تفعيل بائع خارج الفرع المحدد.";
                return;
              }
            }
            if (operation.type === "shift.close" || operation.type === "shift.cash.transfer") {
              const shift = currentSnapshot.cashierShifts.find((entry) => entry.id === String(payload.shiftId || ""));
              if (!shift || shift.branchId !== access.branchId) {
                rejection = operation.type === "shift.close" ? "لا يمكنك إغلاق وردية خارج الفرع المحدد." : "لا يمكنك تسجيل حركة صندوق خارج الفرع المحدد.";
                return;
              }
              if (operation.type === "shift.cash.transfer") {
                operation.payload = { ...payload, branchId: access.branchId };
                payload = operation.payload;
              }
            }
            if (operation.type === "category.save" || operation.type === "category.delete" || operation.type === "item.toggle") {
              rejection = "إدارة التصنيفات وتفعيل أو إيقاف الأصناف تؤثر على جميع الفروع وتتطلب صلاحية إدارة مركزية.";
              return;
            }
            if (operation.type === "item.save" && payload.item && typeof payload.item === "object") {
              const incoming = payload.item as Record<string, unknown>;
              const existing = currentSnapshot.items.find((item) => item.id === String(incoming.id || ""));
              const oldStock = existing?.stock || {};
              const nextStock = incoming.stock && typeof incoming.stock === "object" ? incoming.stock as Record<string, unknown> : {};
              incoming.stock = Object.fromEntries(currentSnapshot.branches.map((branch) => [
                branch.id, branch.id === access.branchId ? Math.max(0, Number(nextStock[branch.id] ?? oldStock[branch.id] ?? 0)) : Number(oldStock[branch.id] || 0)
              ]));
              if (Array.isArray(incoming.variants)) {
                incoming.variants = incoming.variants.map((value) => {
                  const variant = value as Record<string, unknown>;
                  const oldVariant = existing?.variants?.find((entry) => entry.id === String(variant.id || ""));
                  const oldVariantStock = oldVariant?.stock || {};
                  const nextVariantStock = variant.stock && typeof variant.stock === "object" ? variant.stock as Record<string, unknown> : {};
                  return { ...variant, stock: Object.fromEntries(currentSnapshot.branches.map((branch) => [
                    branch.id, branch.id === access.branchId ? Math.max(0, Number(nextVariantStock[branch.id] ?? oldVariantStock[branch.id] ?? 0)) : Number(oldVariantStock[branch.id] || 0)
                  ])) };
                });
              }
              operation.payload = { ...payload, item: incoming };
            }
            if (operation.type === "business.record.save" || operation.type === "business.record.delete") {
              operation.payload = { ...(operation.payload || {}), skipFinanceSync: true };
            }
          }

          // Append-only transactions can be safely replayed against the latest
          // state. Absolute edits must be rejected when another device changed
          // the shared state after this device's base revision.
          const baseVersion = Number(operation.baseVersion || 0);
          const replacedElsewhere = baseVersion < currentVersion
            ? await events.countDocuments({
                tenantId: storeId,
                sequence: { $gt: baseVersion, $exists: true },
                type: "snapshot.replace",
                deviceId: { $ne: deviceId }
              }, { session })
            : 0;
          if (replacedElsewhere > 0) {
            rejection = "تعارض: استبدل الجهاز الآخر بيانات المنشأة بالكامل بعد آخر مزامنة. لم نطبق تعديلًا قديمًا فوق النسخة الجديدة.";
            return;
          }
          if (!isAppendOnlyOperation(currentSnapshot, operation) && baseVersion < currentVersion) {
            const externalChanges = await events.countDocuments({
              tenantId: storeId,
              sequence: { $gt: baseVersion, $exists: true },
              deviceId: { $ne: deviceId }
            }, { session });
            if (externalChanges > 0) {
              rejection = "تعارض: تم تعديل بيانات مشتركة من جهاز آخر بعد آخر مزامنة. لم نطبق هذا التعديل ولم نحذف نسختك المحلية.";
              return;
            }
          }

          const nextSnapshot = applyShopOperation(currentSnapshot, operation);
          if (operation.type === "hrms.save" && String(operation.payload?.kind || "") === "employees") {
            const employee = operation.payload?.record && typeof operation.payload.record === "object" ? operation.payload.record as Record<string, unknown> : {};
            const employeeId = String(employee.id || "");
            const stopped = String(employee.status || "نشط") === "موقوف";
            if (employeeId) nextSnapshot.users = nextSnapshot.users.map(user => user.employeeId === employeeId
              ? stopped ? { ...user, off: true, employeeStatusDisabled: true } : user.employeeStatusDisabled ? { ...user, off: false, employeeStatusDisabled: false } : user
              : user);
          }
          if (operation.type === "hrms.save" && String(operation.payload?.kind || "") === "employees" && identity.accountId) {
            const employee = operation.payload?.record && typeof operation.payload.record === "object" ? operation.payload.record as Record<string, unknown> : {};
            const employeeId = String(employee.id || "");
            if (employeeId) {
              const users = db.collection("users");
              if (String(employee.status || "نشط") === "موقوف") {
                await users.updateMany({ accountId: identity.accountId, storeId, employeeId }, { $set: { active: false, disabledByEmployeeStatus: true, updatedAt: new Date() } }, { session });
              } else {
                await users.updateMany({ accountId: identity.accountId, storeId, employeeId, disabledByEmployeeStatus: true }, { $set: { active: true, updatedAt: new Date() }, $unset: { disabledByEmployeeStatus: "" } }, { session });
              }
            }
          }
          const nextVersion = currentVersion + 1;
          nextSnapshot.version = nextVersion;
          const nextStoredRecord: Document = {
            ...(current || {}),
            _id: storeId,
            version: nextVersion,
            snapshot: nextSnapshot,
            updatedAt: new Date()
          };
          const nextSnapshotBytes = bsonDocumentByteLength(nextStoredRecord);
          if (shouldRejectSnapshotGrowth(currentSnapshotBytes, nextSnapshotBytes)) {
            rejection = SYNC_SNAPSHOT_TOO_LARGE_MESSAGE;
            return;
          }

          const result = await states.updateOne(
            { _id: storeId, version: currentVersion },
            { $set: { snapshot: nextSnapshot, updatedAt: new Date() }, $inc: { version: 1 } },
            { session }
          );

          if (result.modifiedCount !== 1) {
            throw new Error("حدث تحديث متزامن. أعد المزامنة للحصول على أحدث البيانات.");
          }

          await events.insertOne({
            _id: eventId,
            tenantId: storeId,
            type: operation.type,
            baseVersion: operation.baseVersion ?? null,
            sequence: nextVersion,
            deviceId,
            actorUsername: String(identity.username || ""),
            actorRole: String(access.roleName || (access.privileged ? "مالك/مدير" : "مستخدم")),
            side: identity.side,
            operation,
            createdAt: operation.createdAt ? new Date(operation.createdAt) : new Date(),
            syncedAt: new Date()
          }, { session });
        });

        if (rejection) rejected.push({ id, reason: rejection });
        else {
          appliedIds.push(id);
        }
      } catch (error) {
        const technical = error instanceof Error && /(mongo|mongodb|database|writeconflict|transienttransaction|unknowntransactioncommitresult|econn|timeout|timed out|duplicate key|server selection)/i.test(error.message);
        const message = technical ? "تعذر إتمام العملية الآن، يمكنك المحاولة لاحقًا." : error instanceof Error ? error.message : "تعذر تطبيق العملية.";
        const retryable = technical || message.includes("حدث تحديث متزامن");
        rejected.push({ id, reason: message, ...(retryable ? { retryable: true } : {}) });
      } finally {
        await session.endSession();
      }
    }

    const snapshot = await readSnapshot(storeId, identity.legacyOwner);
    const storedState = await states.findOne({ _id: storeId });
    const snapshotSizeBytes = bsonDocumentByteLength(storedState || { _id: storeId, version: snapshot.version, snapshot });
    const ownerId = String(identity.username || "").trim().toLowerCase();
    const personalSnapshot = { ...snapshot, notes: snapshot.notes.filter((note) => note.ownerId.toLowerCase() === ownerId) };
    return NextResponse.json({
      snapshot: restrictSnapshotForAccess(personalSnapshot, access),
      appliedIds,
      rejected,
      ...(access.privileged ? {
        snapshotSizeBytes,
        snapshotWarning: snapshotSizeBytes >= SYNC_REQUEST_WARNING_BYTES,
        snapshotLimitBytes: SYNC_REQUEST_MAX_BYTES
      } : {}),
      serverTime: new Date().toISOString()
    });
  } catch (error) {
    console.error("[sync] operation failed", error);
    return NextResponse.json({ error: "تعذر إتمام العملية الآن، يمكنك المحاولة لاحقًا." }, { status: 503 });
  }
}


export const GET = withDesktopCors(getsync);
export const POST = withDesktopCors(postsync);
export function OPTIONS(request: Request) { return desktopCorsOptions(request); }
