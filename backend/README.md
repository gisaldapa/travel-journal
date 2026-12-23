# Travel Journal — Backend REST API

Backend REST API untuk aplikasi mobile **Travel Journal** yang dibangun menggunakan **Node.js**, **Express.js**, **MySQL (`mysql2/promise`)**, **JWT**, **bcrypt**, dan **Multer**.

API ini mendukung autentikasi pengguna berbasis JWT, manajemen rencana perjalanan (*Trips*), pencatatan jurnal perjalanan (*Journals*) dengan fitur pencarian dan filter, serta unggah/akses foto terproteksi dengan isolasi kepemilikan data antar akun.

---

## Teknologi yang Digunakan

- **Runtime & Framework:** Node.js, Express.js
- **Database:** MySQL (`mysql2/promise` dengan connection pool & parameterized query)
- **Keamanan & Autentikasi:** `bcrypt` (password hashing), `jsonwebtoken` (Bearer JWT), `cors`
- **Upload File:** `multer` (validasi ekstensi/MIME `.jpg`, `.jpeg`, `.png` dan batas 2MB)
- **Konfigurasi & Development:** `dotenv`, `nodemon`

---

## Struktur Proyek

```text
backend/
├── src/
│   ├── config/
│   │   └── db.js                      # Koneksi pool MySQL dari .env
│   ├── controllers/
│   │   ├── authController.js          # Logika register, login, dan profil (/me)
│   │   ├── tripController.js          # Logika CRUD Trips & validasi kepemilikan
│   │   └── journalController.js       # Logika CRUD Journals, upload & akses foto
│   ├── middlewares/
│   │   ├── authMiddleware.js          # Verifikasi Bearer JWT & attach req.user
│   │   └── uploadMiddleware.js        # Konfigurasi Multer & error handling JSON
│   ├── routes/
│   │   ├── authRoutes.js              # Routing /api/auth
│   │   ├── tripRoutes.js              # Routing /api/trips
│   │   └── journalRoutes.js           # Routing /api/journals
│   └── app.js                         # Entry point Express & konfigurasi global
├── uploads/
│   └── .gitkeep                       # Penyimpanan foto lokal (tidak publik)
├── .env.example                       # Template variabel lingkungan
├── .gitignore                         # Daftar file/folder yang diabaikan Git
├── package.json                       # Dependensi & script npm
├── schema.sql                         # Skema database travel_journal_db
├── travel_journal_postman_collection.json # Koleksi pengujian Postman v2.1
└── README.md                          # Dokumentasi proyek
```

---

## Prasyarat

- **Node.js** v18+ (disarankan versi LTS terbaru)
- **MySQL** / MariaDB (misalnya melalui Laragon, XAMPP, atau MySQL Server)
- **Postman** (opsional, untuk menguji endpoint dengan koleksi yang tersedia)

---

## Cara Instalasi & Menjalankan

### 1. Instal Dependensi

Masuk ke folder `backend` dan pasang dependensi:

```bash
cd backend
npm install
```

### 2. Buat Database MySQL

Import file `schema.sql` ke server MySQL Anda (melalui HeidiSQL, phpMyAdmin, atau CLI):

```bash
mysql -u root -p < schema.sql
```

Perintah ini akan membuat database `travel_journal_db` beserta 3 tabel:
- `users`
- `trips` (`FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`)
- `journals` (`FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`, `FOREIGN KEY (trip_id) REFERENCES trips(id) ON DELETE SET NULL`)

### 3. Konfigurasi Variabel Lingkungan (`.env`)

Salin `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

Kemudian isi nilai pada file `.env` sesuai konfigurasi lokal Anda:

```env
PORT=3000

DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=travel_journal_db

JWT_SECRET=ganti_dengan_string_acak_yang_panjang_dan_aman
JWT_EXPIRES_IN=7d
```

> **Catatan:** Jangan pernah melakukan commit file `.env` ke repositori Git.

### 4. Jalankan Server

Mode pengembangan (dengan auto-reload `nodemon`):

```bash
npm run dev
```

Mode produksi:

```bash
npm start
```

Server akan berjalan di `http://localhost:3000` (atau sesuai `PORT` di `.env`). Anda dapat mengecek status server melalui `GET /api/health`.

---

## Daftar Endpoint API

Semua endpoint terproteksi memerlukan header berikut:

```http
Authorization: Bearer <token_jwt>
```

### 1. Health Check

| Method | Endpoint | Akses | Deskripsi |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Publik | Mengecek apakah server API berjalan normal |

### 2. Autentikasi (`/api/auth`)

| Method | Endpoint | Akses | Deskripsi |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Publik | Registrasi akun baru (`name`, `email`, `password` min. 6 karakter). Mengembalikan `409` jika email sudah terdaftar. |
| `POST` | `/api/auth/login` | Publik | Login dan mendapatkan token JWT beserta data user tanpa `password_hash`. Mengembalikan `401` jika kredensial salah. |
| `GET` | `/api/auth/me` | JWT | Mengambil profil pengguna yang sedang login tanpa `password_hash`. |

### 3. Trips (`/api/trips`)

| Method | Endpoint | Akses | Deskripsi |
| --- | --- | --- | --- |
| `GET` | `/api/trips` | JWT | Mengambil daftar seluruh trip milik pengguna yang sedang login. |
| `POST` | `/api/trips` | JWT | Membuat trip baru (`trip_name`, `destination`, `start_date`, `end_date` dengan syarat `end_date >= start_date`). |
| `PUT` | `/api/trips/:id` | JWT | Memperbarui trip milik sendiri (`403` jika milik akun lain, `404` jika tidak ditemukan). |
| `DELETE` | `/api/trips/:id` | JWT | Menghapus trip milik sendiri (`trip_id` pada jurnal terkait otomatis menjadi `NULL`). |

### 4. Journals (`/api/journals`)

| Method | Endpoint | Akses | Deskripsi |
| --- | --- | --- | --- |
| `GET` | `/api/journals` | JWT | Mengambil daftar jurnal milik sendiri. Mendukung query opsional `?search=` (cari `title` atau `location_name`) dan `?trip_id=`. |
| `POST` | `/api/journals` | JWT | Membuat jurnal baru (`title`, `story`, `visit_date`, `location_name`, opsional `trip_id`, `latitude`, `longitude`). Jika `trip_id` diisi, kepemilikan trip divalidasi di database. |
| `GET` | `/api/journals/:id` | JWT | Mengambil detail jurnal milik sendiri (`403` jika milik akun lain, `404` jika tidak ada). |
| `PUT` | `/api/journals/:id` | JWT | Memperbarui jurnal milik sendiri beserta validasi kepemilikan `trip_id` bila diubah. |
| `DELETE` | `/api/journals/:id` | JWT | Menghapus jurnal milik sendiri sekaligus menghapus file foto terkait di folder `uploads/` bila ada. |

### 5. Upload & Akses Foto Jurnal

| Method | Endpoint | Akses | Deskripsi |
| --- | --- | --- | --- |
| `POST` | `/api/journals/:id/photo` | JWT | Mengunggah foto jurnal (`multipart/form-data`, field `photo`). Hanya menerima `.jpg`, `.jpeg`, `.png` maksimal **2MB**. Menghapus foto lama jika sudah ada. |
| `GET` | `/api/journals/:id/photo` | JWT | Mengunduh/menampilkan file foto jurnal setelah validasi JWT dan kepemilikan jurnal. |

---

## Fitur Keamanan yang Diterapkan

1. **Perlindungan SQL Injection:** Seluruh query MySQL menggunakan *parameterized query* (`?`).
2. **Hashing Password:** Password di-hash menggunakan `bcrypt` dan kolom `password_hash` tidak pernah dikembalikan dalam response API.
3. **Isolasi Kepemilikan Data (IDOR Prevention):** Setiap operasi detail, ubah, hapus, unggah foto, akses foto, dan relasi `trip_id` memvalidasi bahwa data benar-benar milik `req.user.id`.
4. **Akses Foto Terproteksi:** Folder `uploads/` tidak diekspos via `express.static`; file hanya dapat diakses lewat `GET /api/journals/:id/photo` dengan token JWT pemiliknya, dan pembacaan/penghapusan file memakai `path.basename()` untuk mencegah *path traversal*.
5. **Validasi Kepemilikan Sebelum Upload:** Pada `POST /api/journals/:id/photo`, kepemilikan jurnal diverifikasi terlebih dahulu sebelum Multer menyimpan file ke disk.

---

## Pengujian dengan Postman

1. Buka Postman dan import file `travel_journal_postman_collection.json`.
2. Pastikan variabel koleksi `base_url` mengarah ke server lokal Anda (default: `http://localhost:3000`).
3. Jalankan request secara berurutan mulai dari folder **1. Auth** -> **2. Trips** -> **3. Journals**:
   - Script otomatis pada request **Login** dan **Create** akan mengisi variabel koleksi (`token_user_a`, `token_user_b`, `trip_id_a`, `journal_id_a`) secara otomatis.
4. Jalankan folder **Negative Tests** untuk memverifikasi penanganan error dan isolasi keamanan antar akun:
   - Login dengan password salah (`401`)
   - Akses `/api/auth/me` tanpa token (`401`)
   - Registrasi email duplikat (`409`)
   - Buat trip dengan `end_date < start_date` (`400`)
   - Akses detail, ubah, hapus, dan lihat foto jurnal milik akun lain (`403`)
   - Buat jurnal menggunakan `trip_id` milik akun lain (`403`)
