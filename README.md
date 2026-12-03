# PlanOS — منظم يومك ومراقب إنتاجيتك (اللاب + الأندرويد)

## هيكل المشروع
- `supabase/schema.sql`: جداول قاعدة البيانات السحابية (المهام، نشاط اللاب والموبايل، قواعد التصنيف، تقارير اليوم).
- `tracker/`: مراقب اللاب لويندوز (`tracker.py`).
- `app/`: تطبيق الويب والموبايل (React + Vite + Capacitor Android).
- `android-plugin/UsageStatsPlugin.java`: إضافة الأندرويد لمراقبة استخدام تطبيقات الموبايل.

---

## 1. تشغيل التطبيق على اللاب والموبايل (سريع)
1. شغّل مراقب اللاب:
   ```powershell
   cd d:\Plan\tracker
   python tracker.py
   ```
2. شغّل واجهة التطبيق:
   ```powershell
   cd d:\Plan\app
   npm run dev
   ```
3. افتح الرابط على اللاب: `http://localhost:5173` (أو من الموبايل على نفس الـ Wi-Fi باستخدام IP اللاب).

---

## 2. ربط السحابة (Supabase) للمزامنة في أي وقت
1. اعمل مشروع مجاني على [supabase.com](https://supabase.com).
2. افتح **SQL Editor** وشغّل محتوى ملف `supabase/schema.sql`.
3. من **Project Settings -> API** انسخ `Project URL` و `anon public key`.
4. حطهم في:
   - ملف `d:\Plan\tracker\.env` (انسخ `.env.example` لـ `.env`).
   - صفحة **الإعدادات** جوه تطبيق PlanOS.

---

## 3. تحويل التطبيق لتطبيق أندرويد (APK) بمراقبة الموبايل
1. جوه `d:\Plan\app`:
   ```powershell
   npm run build
   npx cap add android
   ```
2. انسخ `d:\Plan\android-plugin\UsageStatsPlugin.java` إلى:
   `d:\Plan\app\android\app\src\main\java\com\planos\tracker\UsageStatsPlugin.java`
3. في `AndroidManifest.xml` أضف إذن المراقبة:
   ```xml
   <uses-permission android:name="android.permission.PACKAGE_USAGE_STATS" />
   ```
4. افتح المشروع في Android Studio عبر:
   ```powershell
   npx cap open android
   ```
   واعمل **Build APK**!
