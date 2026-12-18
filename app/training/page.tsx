"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import SystemLogo from "@/components/system-logo";

type TrainingVideo = { id: string; title: string; size: number; createdAt: string };

export default function TrainingPage() {
  const [videos, setVideos] = useState<TrainingVideo[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/api/training-videos", { cache: "no-store" }).then(response => response.json()).then(data => {
      if (active) setVideos(Array.isArray(data.videos) ? data.videos : []);
    }).catch(() => { if (active) setVideos([]); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return <main className="training-page" dir="rtl">
    <header className="training-header"><Link href="/" aria-label="العودة لتسجيل الدخول"><SystemLogo /></Link><Link href="/" className="training-back">العودة لتسجيل الدخول</Link></header>
    <section className="training-intro"><span>دليل البداية</span><h1>ابدأ استخدام السيستم خطوة بخطوة</h1><p>شاهد الدروس التعليمية بالترتيب، وتابع كل درس كجزء من كورس متكامل.</p></section>
    <section className="training-list" aria-label="الدروس التعليمية">
      {loading ? <p className="training-empty">جارٍ تحميل الدروس...</p> : videos.length ? videos.map((video,index)=><article className="training-lesson" key={video.id}>
        <div className="training-lesson-heading"><b>{String(index+1).padStart(2,"0")}</b><h2>{video.title}</h2></div>
        <video controls preload="metadata" src={"/api/training-videos/"+video.id}>المتصفح لا يدعم تشغيل الفيديو.</video>
      </article>) : <p className="training-empty">لم تُرفع الدروس التعليمية بعد. ستظهر هنا فور إضافتها من لوحة المالك.</p>}
    </section>
  </main>;
}
