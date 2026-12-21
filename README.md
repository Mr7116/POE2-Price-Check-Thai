# PoE2 Price Check

โปรแกรม overlay เช็คราคาของใน Path of Exile 2: เอาเมาส์ชี้ไอเทมในเกม กด **Ctrl+D** แล้วจะมีหน้าต่างราคาเด้งขึ้นมา
(แนวคิดเดียวกับ [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2))

## สถานะ
- [x] ขั้นที่ 1: กด Ctrl+D แล้วก็อปไอเทมจากเกมมาแสดงใน overlay
- [x] ขั้นที่ 2: parser (เกมไทย/อังกฤษ) และราคาจาก poe.ninja: currency, ของ stackable, unique
- [x] ขั้นที่ 3: Trade API ค้นด้วยชื่อ (gem, unique ที่ poe.ninja ไม่มี)
- [x] ขั้นที่ 4: ของแรร์: จับคู่ม็อดจากชื่อม็อด + ช่วงค่า (ใช้ได้กับเกมไทย), ค้นใน Trade API
- [x] ขั้นที่ 5: หน้าตั้งค่า, ไอคอนใน tray, ตัวติดตั้ง

## วิธีรัน
```powershell
npm install
npm start
```
- ต้องตั้งเกมเป็น **Windowed Fullscreen** ถ้าเป็น Fullscreen จริง overlay จะไม่แสดงทับเกม
- `npm run dev` คือโหมด debug: log ข้อความไอเทมและผลราคาลง console (ตั้ง `POE2PC_ANY_WINDOW=1` เพิ่มถ้าอยากให้ Ctrl+D ใช้ได้ทุกหน้าต่าง)
- ปิดหน้าต่าง: กด Esc, กดปุ่ม ✕ หรือเลื่อนเมาส์ออกไปไกลๆ

## ทดสอบ
```powershell
npm test
```
เทสต์ parser ใช้ข้อความไอเทมจริงจากเกมใน `fixtures/`

## ตัวติดตั้ง

```
npm run dist
```

ได้ไฟล์ `release/PoE2 Price Check Setup <version>.exe` ติดตั้งแบบรายผู้ใช้ (ไม่ต้องใช้สิทธิ์ admin)
ไฟล์ยังไม่ได้เซ็นชื่อ Windows SmartScreen จึงอาจเตือน ให้กด "More info" → "Run anyway"

- ตั้งค่า (ลีก, คีย์ลัด, เปิดพร้อม Windows): คลิกไอคอนลูกแก้วบรอนซ์ที่ tray หรือเปิดโปรแกรมซ้ำ
- ไอคอนลูกแก้วบรอนซ์แบบพิกเซลอาร์ต วาดขึ้นใหม่ด้วยโค้ด (`node scripts/make-icon.js`) ไม่ได้ใช้ภาพจากเกม

## ออก release ใหม่ (GitHub build ให้อัตโนมัติ)

1. แก้ `"version"` ใน `package.json` เช่น `0.1.2` แล้ว commit
2. สร้าง tag ให้ตรงกับเวอร์ชันแล้ว push:
   ```
   git tag v0.1.2
   git push origin main v0.1.2
   ```
3. GitHub Actions ([.github/workflows/release.yml](.github/workflows/release.yml)) จะรันเทสต์ build ตัวติดตั้ง แล้วสร้าง release พร้อมแนบ `.exe` ให้ (ราว 5-10 นาที ดูได้ที่แท็บ Actions)

ถ้า tag ไม่ตรงกับเวอร์ชันใน `package.json` workflow จะหยุดและไม่สร้าง release
