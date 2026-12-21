import test from "node:test";
import assert from "node:assert/strict";
import { getBusinessTerminology, getBusinessTerminologyOverrides } from "../lib/business-terminology.ts";

test("business terminology replaces generic customer, item and invoice words by activity", () => {
  const clinic = getBusinessTerminologyOverrides("clinic");
  assert.equal(clinic["العميل"], "المريض");
  assert.equal(clinic["العملاء"], "المرضى");
  assert.equal(clinic["اسم العميل"], "اسم المريض");
  assert.equal(clinic["المنتج"], "الخدمة الطبية");
  assert.equal(clinic["الفاتورة"], "إيصال كشف");

  const teachers = getBusinessTerminologyOverrides("teachers");
  assert.equal(teachers["العميل"], "الطالب");
  assert.equal(teachers["العملاء"], "الطلاب");
  assert.equal(teachers["المنتج"], "المادة أو الحصة");
  assert.equal(teachers["رقم الفاتورة"], "رقم إيصال المصروفات");

  const restaurant = getBusinessTerminology("restaurant");
  assert.equal(restaurant.customer, "الزبون");
  assert.equal(restaurant.item, "الوجبة");
  assert.equal(restaurant.invoice, "الأوردر");
});

test("retail domains preserve generic customer terminology but can rename product and invoice terms", () => {
  const terms = getBusinessTerminologyOverrides("mobile-electronics");
  assert.equal(terms["العميل"], "العميل");
  assert.equal(terms["المنتج"], "الجهاز أو الصنف");
  assert.equal(terms["المنتجات"], "الأجهزة والأصناف");
  assert.equal(terms["الفاتورة"], "فاتورة بيع");
});
