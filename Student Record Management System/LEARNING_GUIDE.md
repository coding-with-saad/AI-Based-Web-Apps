# Iss Project se Zero se Kuch Seekhein — Learning Guide

Yeh file khaas us student ke liye hai jis ne yeh project AI ki madad se banaya hai lekin ab usay lagta hai ke apni learning zero hai.

**Baat pehle saaf kar lein:** project AI ne banaya ho, is se aap ka seekhna khatam nahi hota. Aap ne project banwa liya, ab is file se aap **isko parhna, samajhna aur khud chalana** seekhenge. Har section mein asli files ka hawala diya gaya hai jo isi project mein mojood hain — koi nakli ya farzi example nahi.

> **Is file ko kaise parhein?**
> 1. Pehle Section 1–4 parhein (ek hi baar mein, ~20 minute).
> 2. Phir Section 5–6 parhein — yahan aap ko asli "click se database tak" ka safar samajh aayega.
> 3. Section 14 ke exercises **zaroor** karein — parhne se 20% yaad rehta hai, khud karne se 80%.
> 4. Aakhir mein Section 15 ke sawal khud se poochein.
>
> Har section ke aakhir mein **"Yaad rakhein"** line hai — agar poora section bhool jayein to bas wohi ek line yaad rakhein.

---

## 1. Sab se Pehle: Ek Web App 3 Hisso Se Banti Hai

Aap ka yeh project **3 alag-alag programs** ka mil kar bana hai. Yeh baat samajhna sab se zaroori hai:

| Hissa | Project mein kya hai | Kahan chalta hai | Folder |
| --- | --- | --- | --- |
| **Frontend** (jo user dekhta hai) | React + Vite + Bootstrap | Browser mein, port **5173** | `client/` |
| **Backend** (dimagh / rules) | Node.js + Express | Server par, port **5000** | `server/` |
| **Database** (yaad-dasht) | MongoDB | Port **27017** | (alag program) |

**Restaurant ki misaal:**
- **Frontend = dining area + menu card.** Customer ko sirf yahan baithna aata hai. Woh khana nahi pakata, sirf order deta hai aur khana dekhta hai.
- **Backend = waiter + kitchen.** Order leta hai, rules check karta hai ("yeh dish khatam hai"), khana banwata hai aur wapas laata hai.
- **Database = store room / fridge.** Saara asli maal (student records) yahan para hota hai. Restaurant band ho jaye to bhi fridge ka maal mehfooz rehta hai.

Aap ka **browser** (frontend) aur **backend** do alag programs hain jo **HTTP** ke zariye baat karte hain. Isi liye aap ko aik kaam ke liye 2 alag terminals chalane pare: `server` wala aur `client` wala.

**Yaad rakhein:** Frontend = dikhana + input lena. Backend = rules + kaam. Database = data save karna. Teeno ko **chalna** parta hai.

---

## 2. API kya hota hai? HTTP, URL, Method, Status Code

### 2.1 API = do programs ke beech "baat-cheet ka contract"

Jab frontend ko students ki list chahiye hoti hai to woh bolta hai:

```text
GET http://localhost:5000/api/students
```

Backend jawab deta hai (JSON mein):

```json
{
  "success": true,
  "count": 10,
  "data": [ { "_id": "...", "studentName": "Ali Hassan", ... } ]
}
```

Isi ko **API call** kehte hain. Aap ke project ka saara API `server/routes/studentRoutes.js` mein define hai.

### 2.2 URL ko kaise parhein

```text
http://localhost:5000/api/students/search?name=Ali
  │       │        │        │        │     └── query parameter (search ka input)
  │       │        │        │        └──────── resource ka naam (students)
  │       │        │        └───────────────── API ka prefix (/api)
  │       │        └────────────────────────── port
  │       └─────────────────────────────────── host (aap ka apna computer)
  └─────────────────────────────────────────── protocol
```

- `localhost` ka matlab "yehi computer".
- **Port** ek darwaze ka number hai: ek hi computer par frontend `5173`, backend `5000`, MongoDB `27017` — teeno alag darwaze use karte hain.
- `:id` (jaise `/api/students/66b7f0c2...`) ek **route parameter** hai — is jagah asli student ki MongoDB ID aati hai.

### 2.3 HTTP Methods — "kya karna hai"

| Method | Matlab | Is project mein | Success code |
| --- | --- | --- | --- |
| **GET** | Data **mangna** (kuch badalna nahi) | `GET /api/students`, `GET /api/students/:id`, `GET /api/students/search` | `200` |
| **POST** | Naya record **banana** | `POST /api/students` | `201` (naya bana) |
| **PUT** | Record **update** karna | `PUT /api/students/:id` | `200` |
| **DELETE** | Record **hataana** | `DELETE /api/students/:id` | `200` |

Inhi chaaron ko mila kar **CRUD** kehte hain: **C**reate, **R**ead, **U**pdate, **D**elete.

### 2.4 Status Code — "kaam kaisa raha"

Server har jawab ke saath ek 3-digit number bhejta hai. Is project mein yeh sab asli mein use hue hain:

| Code | Matlab | Project mein kab aata hai |
| --- | --- | --- |
| **200 OK** | Sab theek | list mil gayi, update ho gaya, delete ho gaya |
| **201 Created** | Naya ban gaya | naya student save hua |
| **400 Bad Request** | Aap ki bheji cheez ghalat hai | email ghalat, semester 9, id `abc`, JSON toota hua |
| **404 Not Found** | Cheez mojood nahi | student delete ho chuka hai / galat URL |
| **409 Conflict** | Takrao | wohi roll number pehle se mojood hai |
| **413 Payload Too Large** | Body barri hai | 10 kb se zyada bheja |
| **500 Internal Server Error** | Server mein unexpected masla | code mein bug |
| **503 Service Unavailable** | Service abhi dastiyab nahi | MongoDB band ho gaya |

**Yaad rakhein:** `2xx` = kaam ho gaya, `4xx` = **aap ki** request mein masla, `5xx` = **server/database** mein masla. Frontend inhi codes ko parh kar "Duplicate roll number" ya "Database unavailable" jaisa saaf message dikhata hai (`client/src/services/api.js`).

### 2.5 JSON kya hai

`JSON` sirf text likhne ka ek tareeqa hai jo har language samajh leti hai:

```json
{ "studentName": "Ali Hassan", "semester": 5, "section": "A" }
```

- `{ }` = ek object (ek student)
- `[ ]` = list (kai students)
- Naam hamesha double quotes `" "` mein, aur commas se alag.

**Yaad rakhein:** HTTP method batata hai **kya karna hai**, URL batata hai **kis cheez par**, status code batata hai **result kya raha**, aur JSON mein **data** aata hai.

---

## 3. Backend ka Safar — Ek Request Andar Kaise Aati Hai

Ab `server/` ke folder ko file-by-file parhein. Har request in 6 stations se guzarti hai:

```text
Request
  ↓
1. server.js      → server start, MongoDB connect, port 5000 par sunna
  ↓
2. app.js         → middleware: cors(), express.json(), /api/students mount
  ↓
3. routes/studentRoutes.js  → kaun sa URL + method kis function par jaye
  ↓
4. middleware/validateObjectId.js → :id sahi ObjectId hai ya nahi
  ↓
5. controllers/studentController.js → asli kaam (Student.create / find / ...)
  ↓
6. models/Student.js → validation rules + unique index
  ↓
MongoDB (students collection)
  ↑
Jawab wapas JSON mein; ghalti ho to middleware/errorMiddleware.js usay saaf message bana kar bhejta hai
```

### 3.1 `server/server.js` — "on" switch

```js
const PORT = Number(process.env.PORT) || 5000;

await connectDB(process.env.MONGODB_URI);
const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
```

Yahan 3 kaam hote hain: `.env` se settings parhna, MongoDB se connect karna (na ho to error + exit), aur port par sunna shuru karna.

### 3.2 `server/app.js` — "darvwaza" aur middleware

```js
app.use(cors());                          // doosre port se aane wali request allow
app.use(express.json({ limit: '10kb' })); // JSON body ko parhna, 10kb tak
app.use('/api/students', studentRoutes);  // saare student URLs yahan se shuru
app.use(notFound);                        // koi route na mila → 404 JSON
app.use(errorHandler);                    // sab ghaltiyon ka ek hi ilaaj
```

**Middleware** ek aisa function hai jo request ke **beech mein** chalta hai — jaise darwaze par security guard. `cors()` allow karta hai ke `localhost:5173` (frontend) `localhost:5000` (backend) se baat kar sake; warna browser "CORS error" de deta.

### 3.3 `server/routes/studentRoutes.js` — "kaun sa URL kahan jaye"

```js
router.get('/search', searchStudents);     // /search pehle!

router.route('/').post(createStudent).get(getAllStudents);

router
  .route('/:id')
  .get(validateObjectId('id'), getStudentById)
  .put(validateObjectId('id'), updateStudent)
  .delete(validateObjectId('id'), deleteStudent);
```

Do seekhne wali baatein yahan:
1. **`/search` ko `/:id` se pehle likha gaya hai.** Agar `/:id` pehle hota to Express `"search"` ko ek id samajh leta. Order matter karta hai.
2. `:id` wale routes par `validateObjectId('id')` laga hai — yeh `middleware/validateObjectId.js` pehle hi check kar leta hai ke id 24-hex-character wali MongoDB ID hai ya nahi; nahi to seedha `400`.

### 3.4 `server/controllers/studentController.js` — "asli kaam"

Yeh sab se ahem file hai. Har function ek HTTP method ka kaam karta hai. Do examples:

```js
// GET /api/students — sab students, naye pehle
export const getAllStudents = async (req, res, next) => {
  try {
    const students = await Student.find().sort({ createdAt: -1 });
    return res.status(200).json({ success: true, count: students.length, data: students });
  } catch (error) {
    return next(error); // errorMiddleware ko de do
  }
};
```

```js
// POST /api/students — naya student
const student = await Student.create(req.body);
return res.status(201).json({ success: true, message: 'Student created successfully', data: student });
```

Aur update mein yeh samajhne wali baat hai:

```js
for (const field of EDITABLE_FIELDS) {          // sirf 8 allowed fields
  if (req.body[field] !== undefined) updates[field] = req.body[field];
}
const student = await Student.findByIdAndUpdate(req.params.id, updates, {
  returnDocument: 'after',  // updated record wapas do
  runValidators: true,      // schema ke rules phir se lagao
});
```

Yani `PUT` mein aap **sirf kuch fields** bhej sakte hain — baqi purani values waise hi rehti hain. Aur koi bhi extra/nakli field (jaise `isAdmin: true`) ignore ho jati hai, kyunki sirf `EDITABLE_FIELDS` ki list check hoti hai.

**`try/catch` + `next(error)` ka pattern:** har controller ghalti pakad kar central error handler ko deta hai. Is se har jagah alag-alag error code likhne ki zaroorat nahi parti.

### 3.5 `server/models/Student.js` — "database ka naksha"

**Schema** batata hai ke har student document mein kaun se fields honge, kis type ke, aur kya rules lagenge:

```js
studentName: { type: String, required: [true, 'Student name is required'], trim: true, minlength: [2, ...], maxlength: [100, ...] },
semester:    { type: Number, required: true, min: [1, ...], max: [8, ...], validate: { validator: Number.isInteger, ... } },
rollNumber:  { type: String, required: true, unique: true, trim: true, uppercase: true, match: [/^[A-Z0-9-]+$/, ...] },
```

Yahan kuch ahem concepts:
- **`required`, `min`, `max`, `match`** = Mongoose validation. Ghalat data MongoDB tak pohanchne se pehle hi ruk jata hai — is liye `Student.create()` ghalti par `ValidationError` deta hai aur frontend ko `400` milta hai.
- **`trim`, `uppercase`, `lowercase`** = normalisation. `fa22-bcs-001` khud ba khud `FA22-BCS-001` ban jata hai, is liye chhote-bare harf se duplicate nahi ban sakta.
- **`unique: true`** = Mongoose ek **unique index** banata hai MongoDB mein (index ka naam `rollNumber_1`). Duplicate dalne ki koshish par MongoDB error code **`11000`** deta hai, jise error handler `409 Conflict` bana deta hai. Yeh check database khud karta hai — sirf code ki zid nahi.
- **`timestamps: true`** = har record par `createdAt` aur `updatedAt` khud lag jate hain.

**Mongoose** asal mein MongoDB ke upar ek "translator" hai: woh schema/validation/model deta hai, jo raw MongoDB mein nahi hota.

### 3.6 `server/middleware/errorMiddleware.js` — "sab ghaltiyon ka ek ilaaj"

Yeh file har error ko pehchan kar sahi status code aur saaf message deti hai:

| Error ki qism | Status | Message |
| --- | --- | --- |
| Mongoose `ValidationError` | `400` | `Validation failed` + har field ka message |
| Duplicate key (`code === 11000`) | `409` | roll number pehle se mojood hai |
| `CastError` (maslan semester `"abc"`) | `400` | `Semester must be a valid number` |
| JSON toota hua | `400` | `Invalid JSON in request body` |
| Body 10kb se barri | `413` | `Request body is too large` |
| Database connect nahi | `503` | `Database is currently unavailable...` |
| Koi aur unexpected | `500` | `Internal server error` (asli error sirf server par log hota hai, client ko stack trace nahi milta) |

**Yaad rakhein:** Backend mein har request ka safar hota hai: `server.js → app.js → route → middleware → controller → model → MongoDB`, aur ghalti ho to `errorMiddleware` saaf JSON bhejta hai.

---

## 4. MongoDB — Data Asal Mein Kahan Rehta Hai

- **Database:** `student_record_management`
- **Collection:** `students` (collection = table jaisa, lekin documents ki list)
- **Document:** ek student ka record, jo JSON jaisa dikhta hai (MongoDB mein **BSON** hota hai)
- **`_id`:** har document ki automatic unique ID, 24 characters wali hex string (ObjectId). Isi ko URL mein `:id` ki jagah use karte hain.
- **Index:** kitaab ke aakhir wali table-of-contents jaisa — search/unique check tez karta hai. Yahan `_id_` aur `rollNumber_1` (unique) hain.

Aap khud check kar sakte hain (Windows PowerShell):

```powershell
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.countDocuments()"
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "JSON.stringify(db.students.getIndexes())"
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.findOne()"
```

### Seed script (`server/scripts/seedStudents.js`)

Seed = shuru mein demo data dalna. Is project ka seed script 10 farzi (fictional) students dalta hai aur:
- pehle se mojood roll number ko **chhorta hai** (update ya delete nahi karta),
- `upsert` + `$setOnInsert` use karta hai, is liye baar baar chalane se duplicate nahi bante (isko **idempotent** kehte hain).

```bash
cd server
npm run seed
```

**Yaad rakhein:** MongoDB collection mein documents rakhta hai; `_id` unique hoti hai; `unique: true` wala index duplicates ko database level par rokta hai; seed script baar baar chalane se safe hai.

---

## 5. Frontend ka Safar — React App Kaise Chalti Hai

Ab `client/src/` ko parhein. Yahan 3 layer hain:

```text
main.jsx        → app ko HTML ke #root mein lagao, Router + StudentsProvider wrap karo
   ↓
App.jsx         → kaun sa URL kis page ko dikhaye (routes)
   ↓
pages/*.jsx     → har screen (Dashboard, Add, View, Details, Edit)
   ↓
components/*.jsx → chhote reusable tukre (Sidebar, FormField, StudentTable, ConfirmDialog...)
   ↓
hooks/ + context/ + services/ + utils/ → dimagh: data, API calls, validation
```

### 5.1 `main.jsx` — entry point

```jsx
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <StudentsProvider>
        <App />
      </StudentsProvider>
    </BrowserRouter>
  </StrictMode>,
);
```

- `document.getElementById('root')` wohi `<div id="root">` hai jo `client/index.html` mein hai. React poori app usi ke andar banata hai.
- `BrowserRouter` URL ko handle karta hai (bina page reload ke screen badalna — isay **SPA** ya Single Page Application kehte hain).
- `StudentsProvider` poore app ko student data aur uske actions deta hai (neeche detail).
- `StrictMode` sirf development mein kuch cheezon ko jaanchne ke liye **do baar** chalata hai (maslan `useEffect` do baar). Isi liye project mein response ko guard kiya gaya hai taake purana jawab naye ko overwrite na kare.

### 5.2 `App.jsx` — routes

```jsx
<Route element={<DashboardLayout />}>
  <Route path="/" element={<Navigate to="/dashboard" replace />} />
  <Route path="/dashboard" element={<Dashboard />} />
  <Route path="/students" element={<ViewStudents />} />
  <Route path="/students/add" element={<AddStudent />} />
  <Route path="/students/:id" element={<StudentDetails />} />
  <Route path="/students/:id/edit" element={<EditStudent />} />
  <Route path="*" element={<NotFound />} />
</Route>
```

- Har page `DashboardLayout` ke andar hai, yani sidebar + topbar har page par waise hi rehte hain, sirf `<Outlet />` wala hissa badalta hai.
- `:id` route param hai; `useParams()` se page mein nikalta hai.
- `*` = koi bhi anjaan URL → Not Found page (404 jaisa).

### 5.3 `services/api.js` + `services/studentService.js` — API se baat

`api.js` Axios ka ek configured client banata hai:

```js
export const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 10000, // 10 second se zyada intezar nahi
});
```

`studentService.js` mein har endpoint ka ek chhota function hai:

```js
export async function createStudent(student) {
  const response = await api.post('/students', student);
  return response.data.data; // server ne jo student bheja, wohi wapas
}
```

Fayda: poore frontend mein kahin bhi URL haath se nahi likhna parta — sab ek jagah se aata hai. Agar backend ka address badle to sirf `.env` badlein.

Aur `getApiError(error)` (`api.js`) kisi bhi Axios error ko ek **ek jaisi shakal** mein badal deta hai: `{ status, message, fieldErrors }`.

| Agar yeh hua | `status` | Frontend kya dikhata hai |
| --- | --- | --- |
| Server band hai / network fail | `0` | "Cannot reach the backend server. Make sure the API is running at ... and try again." |
| Request timeout | `0` | "The request timed out..." |
| `400` + field errors | `400` | "Please fix the highlighted fields..." + har field ke neeche message |
| `404` | `404` | "Student not found" / "The requested record was not found." |
| `409` duplicate | `409` | "A student with this roll number already exists. Roll numbers must be unique." |
| `503` | `503` | "The database is currently unavailable. Please try again later." |
| `500` | `500` | "The server ran into a problem. Please try again." |

**Yaad rakhein:** `studentService.js` = sirf API calls. `api.js` = base URL + error ko saaf message mein badalna. Yeh dono mil kar "data layer" hain.

### 5.4 `context/StudentsProvider.jsx` — app ka "dimagh"

Yeh sab se ahem React file hai. Ismein 3 states hain aur 5 actions:

```jsx
const [students, setStudents] = useState([]);  // asli records (API se aaye)
const [loading, setLoading] = useState(true);  // abhi load ho raha hai?
const [error, setError] = useState(null);      // koi masla?
```

Actions: `refreshStudents`, `addStudent`, `updateStudent`, `deleteStudent`, `searchStudents`.

Ahem rules jo is file mein nazar aate hain:
- App khulte hi `fetchStudents()` (`GET /api/students`) chalta hai; jab tak jawab na aaye `loading = true`, phir `students` set hote hain. **Koi fake ya hardcoded data nahi.**
- `addStudent` pehle `POST` karta hai; **backend confirm kare** to hi naya student list mein aata hai.
- `updateStudent` pehle `PUT` karta hai; server ka bheja hua updated record list mein replace hota hai.
- `deleteStudent` pehle `DELETE` karta hai; **backend confirm kare** to hi row hat ti hai. Fail ho to record bacha rehta hai aur error aata hai.
- `searchStudents` **do requests ek saath** (`name` aur `rollNumber`) bhejta hai (`Promise.all`) aur dono results ko `Map` se mila kar duplicate hata deta hai.
- `requestIdRef` (useRef) ek counter rakhta hai: agar koi purani, dheemi request baad mein jawab le kar aaye to woh **ignore** ho jati hai (stale response se bachao).

`StudentsProvider` apni values context ke zariye neeche bhejta hai:

```jsx
<StudentsContext.Provider value={value}>{children}</StudentsContext.Provider>
```

Aur pages `useStudents()` hook se wohi cheezein nikalte hain — isi liye ek page par add karne se **dashboard aur table dono** foran update ho jate hain (kyunke sab ek hi `students` state use karte hain).

**Yaad rakhein:** Context = ek jagah rakha hua shared data jo poori app ko milta hai. Backend confirm hone se pehle UI mein koi tabdeeli nahi.

### 5.5 `StudentForm.jsx` — ek hi form, do jagah

Yeh component **Add** aur **Update** dono mein use hota hai. Farq sirf **props** ka hai:

```jsx
// AddStudent.jsx
<StudentForm mode="add" submitLabel="Add Student" onSubmit={handleSubmit} />

// EditStudent.jsx
<StudentForm mode="edit" initialValues={...} submitLabel="Update Student" onSubmit={handleSubmit} ... />
```

Component ke andar 4 states hain: `values` (fields ki values), `errors` (kaun se field mein kya ghalti), `touched` (kaun sa field chhoo liya gaya), `submitting` (request chal rahi hai ya nahi).

- **Controlled input:** input ki value state se aati hai (`value={values[name]}`) aur typing par `onChange` state update karta hai. Isi liye React form ka "malik" hota hai.
- `submitLockRef` (useRef) ek lock hai: button disable hone se pehle hi doosra click rok deta hai — **double submit** se bachao.
- Submit par pehle `validateStudentForm(values)` (client validation) chalti hai; ghalti ho to koi request nahi jati. Sahi ho to `onSubmit(normalizedValues)` chalta hai.
- Agar `onSubmit` `{ fieldErrors: { rollNumber: "..." } }` return kare (server ka 400/409 jawab), to woh messages us field ke neeche dikh jate hain.

Aur `AddStudent.jsx` mein ek dilchasp trick:

```jsx
<StudentForm key={formKey} ... />
```

Submit ke baad `formKey` barh jata hai → React form ko **naye sire se** banata hai → form khud ba khud khali ho jata hai. Isay "remount via key" kehte hain.

### 5.6 Baqi files ka kaam (ek nazar mein)

| File / folder | Kaam |
| --- | --- |
| `layouts/DashboardLayout.jsx` | Sidebar + Topbar + `<Outlet />` + footer; mobile drawer open/close |
| `pages/Dashboard.jsx` | `students` se stats (total, departments, semesters), recent records, overview |
| `pages/ViewStudents.jsx` | search, filters, pagination, delete confirm, loading/error/empty states |
| `pages/EditStudent.jsx` | `GET /api/students/:id` se form pre-fill, `PUT` se save |
| `pages/StudentDetails.jsx` | ek student ki poori detail; invalid/missing id par "Student not found" |
| `pages/NotFound.jsx` | galat URL par 404 jaisa page |
| `components/StudentTable.jsx` | desktop par table, chhoti screen par cards |
| `components/ConfirmDialog.jsx` | delete se pehle "Delete student?" modal |
| `components/ErrorState.jsx` / `EmptyState.jsx` / `LoadingState.jsx` | error + retry / khali list / spinner |
| `utils/validators.js` | client-side validation rules (backend schema jaisi) |
| `utils/constants.js` | departments, semesters, sections, per-page count, debounce time |
| `components/Sidebar.jsx`, `Topbar.jsx`, `StatCard.jsx`, ... | UI ke dher saare chhote tukre |

**Yaad rakhein:** React mein UI = state ka natija. State badlo → screen khud badal jati hai. Data ka asli ghar `StudentsProvider` hai.

---

## 6. Pura Safar: "Add Student" Button Dabane Se MongoDB Tak

Yeh section sab se zyada yaad rakhne layak hai. Maan lein aap ne 8 fields bhar kar **Add Student** dabaya:

1. **`StudentForm.jsx`** ka `handleSubmit` chala. Pehle `validateStudentForm(values)` se sab fields check hue.
2. Sab sahi → `normalizeStudentValues(values)` se values saaf huin: strings trim, roll number uppercase, email lowercase, semester `Number()`.
3. `onSubmit(values)` chala jo **`AddStudent.jsx`** ka `handleSubmit` hai.
4. Woh **`addStudent(values)`** call karta hai — yeh `StudentsProvider` se aaya tha.
5. Provider **`createStudent(values)`** (`studentService.js`) call karta hai → `api.post('/students', values)` → browser se request gayi:
   ```text
   POST http://localhost:5000/api/students
   Content-Type: application/json
   { "studentName": "Phase 4 UI Student", "rollNumber": "SP25-CS-908", ... }
   ```
6. **Express** (`app.js`) ne `cors()` + `express.json()` chalaya, `students` route par bheja.
7. **`routes/studentRoutes.js`** ne `POST /` → `createStudent` controller par bheja.
8. **Controller** ne `Student.create(req.body)` kiya.
9. **Mongoose `Student` model** ne validation (required, min/max, regex) aur normalisation (uppercase roll, trim) chalaya. Ghalat ho to `ValidationError` → error middleware → **`400`** wapas.
10. **MongoDB** ne record `students` collection mein save kiya. Roll number pehle se ho to unique index ne `11000` error diya → error middleware → **`409`** wapas.
11. Success → controller ne **`201`** ke saath naya student (uski `_id`, `createdAt` ke saath) bheja.
12. Browser mein **Axios** ne jawab liya → `studentService` ne `response.data.data` return kiya → provider ne wohi record `students` state mein sab se aage daal diya → `AddStudent` ne success alert dikhaya aur `key` badal kar form reset kiya. **Dashboard aur View Students foran** naye record ke saath update ho gaye.

Ab isi tarah **Delete** ka ulta safar samjhein: `ConfirmDialog` → `deleteStudent(id)` → `DELETE /api/students/:id` → `findByIdAndDelete` → `200` → state se record hata → list/dashboard se gayab. Agar backend `DELETE` fail kare to record **list mein hi rehta hai** aur error dikhta hai — yani UI jhoot nahi bolta.

**Yaad rakhein:** UI → provider → service → HTTP → route → controller → model → MongoDB → wapas JSON → state update → UI. Yeh 1 line ka flow poore project ki jaan hai.

---

## 7. React ke 8 Concepts Jo Iss Project Mein Asli Mein Use Hue Hain

| Concept | Kya hai | Is project mein kahan |
| --- | --- | --- |
| **Component** | UI ka ek tukra jo function ki tarah likha jata hai | `Dashboard()`, `StudentForm()`, `Sidebar()` |
| **JSX** | HTML jaisa syntax JavaScript ke andar | `<Button variant="primary">Add Student</Button>` |
| **Props** | Parent se child ko bheji gayi values (read-only) | `StudentForm` ke `mode`, `submitLabel`, `onSubmit` |
| **State (`useState`)** | Component ki apni yaad jo badalne par UI dobara render hoti hai | `values`, `errors`, `submitting`; provider ke `students`, `loading`, `error` |
| **Effect (`useEffect`)** | Render ke baad "side kaam" — jaise API call | App start par `fetchStudents()` |
| **Context** | Data jo poore tree ko bina har level se prop bheje mil jata hai | `StudentsProvider` + `useStudents()` |
| **Ref (`useRef`)** | Aisi value jo badalti hai lekin re-render **nahi** karwati | `submitLockRef` (double-submit lock), `requestIdRef` (stale response) |
| **Conditional rendering / lists** | `condition ? A : B`; `.map()` se list | loading ? spinner : error ? error : table; rows par `.map()` aur `key={student._id}` |

Do extra hooks jo provider mein hain:
- `useMemo` — context ki `value` object ko tab hi dobara banata hai jab koi cheez waqai badle (warna har render par naya object banne se sab pages dobara render hote).
- `useCallback` — functions ko yaad rakhta hai taake woh har render par naye na banein.

Aur ek ahem React usool: **`loading` → error → data** — teenon haalat ka alag UI hota hai. Project mein teenon asli hain:
- `LoadingState` (spinner),
- `ErrorState` (message + "Try again"),
- `EmptyState` ("No students yet" / "No matching students" / "Student not found").

**Yaad rakhein:** React mein screen ko seedha haath se nahi badalte — **state badal kar** React ko batate hain ke dobara render kare.

---

## 8. Async JavaScript — `async`, `await`, Promise

API call mein time lagta hai (50 ms se le kar 10 second tak). Agar JavaScript ruk kar intezar karti to browser freeze ho jata. Is liye API calls **asynchronous** hain:

```js
export async function fetchStudents() {
  const response = await api.get('/students'); // yahan tak "ruk kar" jawab ka intezar
  return response.data.data;
}
```

- `async` function ka matlab: yeh hamesha ek **Promise** return karega (aane wale waqt mein milne wala result).
- `await` ka matlab: "is Promise ka jawab aane tak yahan ruko" — lekin sirf isi function ke andar, baqi page chalta rehta hai.
- Promise fail ho to `try { ... } catch (error) { ... } finally { ... }` se pakadte hain.
  - `try` = kaam; `catch` = agar kuch ghalat ho; `finally` = har haal mein (jaise `loading` ko `false` karna).
- `.then(...).catch(...).finally(...)` — wahi cheez chain ki shakal mein (provider ke `useEffect` mein yeh style use hua hai).
- `Promise.all([...])` — kai async kaam **ek saath** shuru karo aur sab ke jawab ka intezar karo (search mein do queries isi se chalti hain).

**Yaad rakhein:** Network kaam hamesha `async/await` + `try/catch` se karein; ghalti ko chupayen nahi — user ko samajh aane wala message dikhayen.

---

## 9. Validation Dono Taraf — Aur Kyun

| | Frontend (`client/src/utils/validators.js`) | Backend (`server/models/Student.js`) |
| --- | --- | --- |
| Kaam | Form mein foran ghalti dikhana, ghalat request bhejne se rokna | Har data ko rokna — chahe frontend ko bypass kar ke aaye |
| Misal | "Email address is required." | "Email is required" / "Please provide a valid email address" |

Sawal: **Frontend validation hai to backend kyun?** Kyunke frontend ko koi bhi bypass kar sakta hai — `curl`, Postman, ya badal diya gaya JavaScript. Isi liye asli bharosa **backend** par hota hai; frontend sirf user ka tajurba behtar banata hai. Dono ke rules milte hain (same regex/limits) taake messages ek jaise lagein.

Client-side rules ka khulasa:
- `studentName`: required, 2–100 characters
- `rollNumber`: required, 3–30, sirf letters/numbers/hyphens (e.g. `FA22-BCS-001`)
- `email`: required, email ka format, max 254
- `department`: required, 2–100
- `semester`: required, **poora number 1 se 8 tak**
- `section`: required, max 10
- `contactNumber`: required, 7–20 digits, optional leading `+`
- `address`: required, 3–300 characters

Aur **server-side** par ek extra rule hai jo frontend akele nahi laga sakti: **roll number unique** hai — kyunke iske liye database dekhna parta hai (409).

**Yaad rakhein:** Frontend validation = achha tajurba (UX). Backend validation + database index = **asli suraksha**.

---

## 10. Search Aur "Duplicate Roll Number" Ka Concept

### 10.1 Search kaise hota hai

`GET /api/students/search?name=Ali` par controller:

```js
filter.studentName = { $regex: escapeRegex(name.trim()), $options: 'i' };
```

- `$regex` = pattern search; `$options: 'i'` = **i**nsensitive, yani `ali`, `Ali`, `ALI` sab chalein.
- Yeh **partial** match hai: `Ali` `"Ali Hassan"` mein mil jata hai.
- `escapeRegex(...)` user ke input ke khaas characters (`.*+?` waghera) ko safe karta hai. Warna koi `.*` likh kar **saare** records nikal sakta tha, ya bura regex server par bojh daal sakta tha.
- Naam aur roll number dono ek saath bhejne par **dono** match hone chahiye.
- Koi parameter na ho ya khali ho → `400`.

Frontend par typing ke sath search **debounce** hota hai (`SEARCH_DEBOUNCE_MS` = 350 ms): har harf par request nahi jati, sirf jab typing 350 ms ke liye ruk jaye — network bachta hai. Search ka natija aane se pehle spinner, aur purana jawab naye ko kharab na kare iska bhi khyal rakha gaya hai.

### 10.2 Duplicate roll number — 409 ka safar

Maan lein aap ne ek roll number dobara add karne ki koshish ki:
1. Frontend validation pass ho jati hai (format sahi hai; uniqueness frontend check nahi kar sakta).
2. `POST /api/students` jati hai.
3. Mongoose schema par `unique: true` hai → MongoDB ka unique index duplicate rok deta hai aur error `code: 11000` deta hai.
4. `errorMiddleware.js` isay pehchanta hai → `409` + `errors.rollNumber`.
5. `getApiError` isay saaf message banata hai: *"A student with this roll number already exists. Roll numbers must be unique."*
6. Form us message ko alert aur roll number field ke neeche dikhata hai; `students` state **nahi** badalti kyunke record bana hi nahi.

Aur `Trim` + `uppercase` ki wajah se `fa22-bcs-001` bhi `FA22-BCS-001` se takra kar 409 deta hai. Yeh **database-level** guarantee hai — do requests ek hi second mein aayein tab bhi duplicate nahi ban sakta.

**Yaad rakhein:** Search = regex + escape + case-insensitive + debounce. Duplicate roll = MongoDB unique index → 11000 → 409.

---

## 11. `.env` aur Secrets — Kya Kabhi Git Mein Nahi Jana Chahiye

- `server/.env` mein `PORT` aur `MONGODB_URI` hota hai. `MONGODB_URI` mein Atlas ka username/password ho sakta hai — **secret**.
- `client/.env` mein `VITE_API_BASE_URL` hoti hai.
- In files ko `.gitignore` ignore karta hai; repo mein sirf **`.env.example`** (namoona, bina asli values) jata hai.
- Frontend ki env variables ka naam `VITE_` se shuru hota hai aur yeh build ke waqt client mein chali jati hain — is liye **frontend mein secret kabhi na rakhein**.

Yeh bhi yaad rakhein: `node_modules/` aur `client/dist/` (build ka natija) bhi commit nahi hote — inhein `npm install` aur `npm run build` se dobara banaya ja sakta hai.

**Yaad rakhein:** Code aur settings alag rakhein: settings `.env` mein, namoona `.env.example` mein, aur asli `.env` hamesha git se bahar.

---

## 12. Testing — 3 Layer Jin Se Project Par Bharosa Hota Hai

| Layer | File / tool | Kya check karta hai |
| --- | --- | --- |
| **Backend integration tests** | `server/tests/students.test.js` (`node:test`) | Asli Express app + asli MongoDB test DB (`..._test`, baad mein delete). 13 tests: CRUD, validation, duplicate roll, search, invalid id, 404, etc. |
| **Postman collection** | `docs/postman/*.json` | 16 requests, 35 assertions — har endpoint + error case, status code aur JSON shape. |
| **Browser/UI checks** | Headless Edge + CDP (report: `docs/FINAL_VERIFICATION.md`) | Asli UI: dashboard ke numbers, search, add, validation messages, delete confirm, mobile view, backend band hone par error + retry. |

Aur manual commands:

```bash
cd server
npm test          # 13 tests; alag _test DB use hoti hai, aap ka demo data safe
```

```bash
cd client
npm run lint      # oxlint — code ki ghaltiyan
npm run build     # production build ban kar rahi hai ya nahi
```

**Integration test** = poora system saath mila kar test karna (sirf ek function nahi, balke HTTP request → route → controller → asli DB). Isi liye test **fake** nahi hote.

**Aap ke liye sabq:** Test sirf "sab theek hai" kehne ke liye nahi — test **prove** karta hai, aur jab aap code badlein to foran bata deta hai ke kuch toota to nahi. AI se banaye project mein bhi aap khud test chala kar tasalli kar sakte hain.

**Yaad rakhein:** `npm test` chala kar khud dekhein ke 13/13 pass hote hain — yeh aap ka pehla "main ne khud verify kiya" wala lamha hai.

---

## 13. Git — Aap ka Code Safe Rakhne Wala System

Project git repo ke andar hai. Sirf 6 commands kaafi hain:

| Command | Matlab |
| --- | --- |
| `git status` | Kya badla, kya naya hai |
| `git add <file>` | Kis file ko commit mein lena hai (chunna) |
| `git commit -m "message"` | Ek **snapshot** banana (local) |
| `git push origin main` | Snapshot GitHub par bhejna |
| `git log --oneline` | Purane snapshots ki list |
| `git diff` | Kya exactly badla hai |

Iss project ki history mein aap dekh sakte hain ke kaam kaise chhote checkpoints mein hua:

```powershell
cd "D:\Web Project"
git log --oneline -8
```

Har phase ki alag commit hai (`feat`, `docs`, `chore` waghera ke saath). Isay **incremental commits** kehte hain: ek waqt par ek chhota, samajh aane wala badlaav — is se ghalti ho to wapas jaana asaan hota hai.

**Yaad rakhein:** `commit` = apne computer par snapshot, `push` = GitHub par. Commit se pehle `git status` aur `git diff --staged` dekhein ke sirf wohi files ja rahi hain jo aap chahte hain (`.env`, `node_modules` kabhi nahi).

---

## 14. Khud Try Karein — 8 Chhote Exercises (Safe)

Yeh sab kuch aap khud kar sakte hain. Har exercise ke aakhir mein "Kya seekha" diya hai. Agar koi cheez badal dein to baad mein wapas purani kar dein.

**Pehle project chalayein** (2 terminals):
```powershell
# Terminal 1
cd "D:\Web Project\Student Record Management System\server"
npm start

# Terminal 2
cd "D:\Web Project\Student Record Management System\client"
npm run dev
```
Browser: <http://localhost:5173>

### Exercise 1 — Browser DevTools se API apni aankhon se dekhein
1. Chrome/Edge mein <http://localhost:5173> kholein, `F12` dabayein → **Network** tab → **Fetch/XHR** filter.
2. Page refresh karein. `students` naam ki request par click karein.
3. **Headers** mein Request URL aur Status `200` dekhein; **Response** mein JSON dekhein.

**Kya seekha:** Frontend asal mein HTTP request bhej raha hai; UI usi JSON ka natija hai.

### Exercise 2 — API ko browser mein seedha kholein
Browser ke address bar mein yeh URLs kholein:
```text
http://localhost:5000/api/students
http://localhost:5000/api/students/search?name=Ali
http://localhost:5000/api/students/search?rollNumber=FA22
http://localhost:5000/api/students/not-a-valid-id
http://localhost:5000/api/students/search
```
Aakhri do par `400` aur saaf JSON message dekhna.

**Kya seekha:** API frontend se azad bhi kaam karta hai; error responses bhi JSON hote hain.

### Exercise 3 — Ek ghalat input frontend par
Add Student form khali chhor kar **Add Student** dabayein; phir email `abc@x` likh kar try karein. Network tab mein dekhein: koi `POST` nahi gaya.

**Kya seekha:** Client validation ghalat request rok deti hai; server tak kuch nahi jata.

### Exercise 4 — Server validation ko Postman/curl se bypass karein
Server ko frontend ke baghair ek ghalat body bhejein (PowerShell mein JSON file bana kar):
```powershell
'{ "studentName": "Test", "rollNumber": "FA22-BCS-001", "email": "not-an-email" }' | Set-Content -Encoding ascii "$env:TEMP\bad.json"
curl.exe -s -X POST http://localhost:5000/api/students -H "Content-Type: application/json" --data-binary "@$env:TEMP\bad.json"
```
Jawab mein `400`, `Validation failed` aur har field ka message dekhein. Phir sahi body se `rollNumber` `FA22-BCS-001` rakhein → `409` duplicate.

**Kya seekha:** Frontend ke baghair bhi server khud sab rules lagata hai — asli suraksha wahi hai. (Yeh duplicate bana hi nahi kyunke 409 aya; DB saaf rehta hai.)

### Exercise 5 — Seed script ki idempotency dekhein
```powershell
cd "D:\Web Project\Student Record Management System\server"
npm run seed
npm run seed
```
Dono baar output dekhein: pehli baar "already existed" zyada, naye records nahi bante. DB count phir bhi 10.

**Kya seekha:** Idempotent script ko dobara chalane se nuqsan nahi hota; `upsert` + `$setOnInsert` ki wajah.

### Exercise 6 — Mongoose schema aur client validators ka message badlein (phir wapas)
1. `client/src/utils/validators.js` mein `'Email address is required.'` ko `'Email likhna zaroori hai!'` karein. Save karein (Vite khud refresh karega). Add form khali submit karein — naya message dekhein. **Phir wapas purana kar dein.**
2. `server/models/Student.js` mein `'Student name is required'` ko badlein, server restart karein, aur Postman/curl se khali body bhejein. **Phir wapas kar dein.**

**Kya seekha:** Har message ki ek jagah hoti hai; frontend aur backend ke apne-apne messages hote hain. (Yeh sab se mazedaar exercise hai — ab aap code ko chhoo kar dekh rahe hain ke woh kaam kaise karta hai.)

### Exercise 7 — MongoDB ko apni aankhon se dekhein
```powershell
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.countDocuments()"
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "JSON.stringify(db.students.getIndexes())"
mongosh "mongodb://127.0.0.1:27017/student_record_management" --eval "db.students.find({}, {studentName:1, rollNumber:1, _id:0}).toArray()"
```
Indexes mein `_id_` aur `rollNumber_1` (unique) dekhein.

**Kya seekha:** MongoDB asli data yahan rakhta hai; unique index ka saboot yahan nazar aata hai.

### Exercise 8 — Backend band kar ke frontend ka error state dekhein
1. Backend wala terminal khol kar `Ctrl + C` dabayein (frontend chalta rahe).
2. Browser mein <http://localhost:5173/students> refresh karein.
3. "Unable to load students" + "Cannot reach the backend server..." + **Try again** button dekhein.
4. Backend dobara `npm start` karein, phir **Try again** dabayein — records wapas aa jayenge.

**Kya seekha:** Backend/database band ho to app crash nahi karta — saaf error aur retry dikhata hai; koi fake data nahi.

### Bonus Exercise 9 — Git history
```powershell
cd "D:\Web Project"
git log --oneline -8
git show --stat ab2b9f9
```
Dekhein ek commit mein kaun si files aayin. (Aap ka apna aage ka koi bhi kaam isi tarah commit/push ho sakta hai.)

---

## 15. Khud Ko Test Karein — 12 Sawal

Pehle khud jawab dein, phir neeche "Jawabaat" se milayein.

1. Browser mein app aur server ki requests kis port par chalti hain?
2. Naya student banane wala HTTP method kaun sa hai aur success status code kya hai?
3. Duplicate roll number par kaun sa status code aata hai aur isay asal mein kaun rokta hai: frontend, controller, ya MongoDB?
4. `PUT /api/students/:id` mein agar sirf `{ "semester": 6 }` bhejein to kya hota hai?
5. `:id` ki jagah `not-a-valid-id` bhejne par kis middleware ne roka aur kya status diya?
6. Frontend ko pata kahan se chalta hai ke API ka address kya hai?
7. `students` list kaun si file hold karti hai, aur kyun sab pages ek saath update hote hain?
8. `useRef` (jaise `submitLockRef` / `requestIdRef`) state se kaise mukhtalif hai?
9. `AddStudent.jsx` mein `<StudentForm key={formKey} />` ka kya faida hai?
10. `$regex` ke saath `$options: 'i'` aur `escapeRegex` kis liye hain?
11. `.env` git mein kyun commit nahi hota aur sirf `.env.example` kyun hota hai?
12. Backend tests (`npm test`) asli development database ko kyun kharab nahi karte?

### Jawabaat

1. Frontend `5173` (Vite dev server), backend `5000` (Express); MongoDB `27017`.
2. `POST /api/students` → `201 Created`.
3. `409 Conflict`; MongoDB ka unique index (`rollNumber_1`, schema mein `unique: true`) rokta hai; error code `11000` ko `errorMiddleware.js` 409 banata hai.
4. Sirf `semester` update hoga, baqi fields waise hi rahenge (`EDITABLE_FIELDS` + `findByIdAndUpdate` + `runValidators: true`); updated document wapas milta hai.
5. `middleware/validateObjectId.js` (`validateObjectId('id')`), status `400`.
6. `client/src/services/api.js` mein `import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'`.
7. `client/src/context/StudentsProvider.jsx` (React context); Dashboard/table/details sab wohi shared `students` state `useStudents()` se parhte hain.
8. `useRef` ki value badalti hai lekin re-render trigger nahi karti; state re-render karwati hai. Lock/counter ke liye ref behtar hai.
9. `key` badalne par React form component ko naye sire se banata hai → form ki state (`values`, `errors`) khud reset ho jati hai.
10. `'i'` = case-insensitive match (`ali` = `Ali`); `escapeRegex` user ke input ke regex special characters ko plain text bana deta hai taake `.*` se sab records na nikal aayein.
11. Kyunke usmein DB connection string/passwords jaise secrets hote hain; `.env.example` sirf namoona hai jo naye developer ko batata hai kaun si values chahiye.
12. Tests `MONGODB_URI` se ek alag database (`<db>_test`) banate hain aur test ke baad usay drop kar dete hain — development data ko chhoote hi nahi.

---

## 16. Aam Ghalat Fehmiyan (Jo AI-Project Use Karne Wale Ko Hoti Hain)

| Ghalat fehmi | Sahi baat |
| --- | --- |
| "Frontend aur backend ek hi cheez hai." | Do alag programs hain; ek band ho to doosra error dikhata hai. |
| "React database se seedha baat karta hai." | React sirf Axios se Express API ko call karta hai; MongoDB se sirf backend baat karta hai. |
| "Frontend validation kaafi hai." | Koi bhi Postman/curl se bypass kar sakta hai; asli validation backend + database mein hai. |
| "Status 200 ka matlab sab theek." | 201, 200, 204 alag meanings; aur 4xx/5xx par bhi response JSON hota hai. |
| "Data hardcoded/list mein para hai." | `students` sirf API se aata hai; backend band ho to koi row nahi dikhti, error dikhta hai. |
| "AI ne bana diya, main kuch nahi kar sakta." | Aap code chhoo sakte hain (Exercise 6), test chala sakte hain, API browser/curl se call kar sakte hain, DB query kar sakte hain. |

---

## 17. Aage Kya Seekhein (Simple Roadmap)

1. **Pehle is project ko confidently chalayein:** `npm start`, `npm run dev`, `npm test`, Exercise 1–9. (1–2 din)
2. **Code parhein, line-by-line, is order mein:**
   `server/models/Student.js` → `server/controllers/studentController.js` → `server/routes/studentRoutes.js` → `client/src/services/studentService.js` → `client/src/context/StudentsProvider.jsx` → `client/src/components/StudentForm.jsx` → `client/src/pages/ViewStudents.jsx`.
3. **JavaScript ki buniyad:** `let/const`, functions, arrays (`map`, `filter`, `find`, `some`, `every`), objects, destructuring, spread `...`, template strings `` ` ``, modules (`import/export`), `async/await`, `try/catch`. (Free: MDN Web Docs)
4. **React ki buniyad:** components, props, `useState`, `useEffect`, forms (controlled inputs), lists & keys, conditional rendering. Phir context (`useContext`).
5. **HTTP & REST:** requests/responses, headers, status codes, JSON, Postman mein collection banana.
6. **MongoDB & Mongoose:** `find`, `findById`, `create`, `findByIdAndUpdate`, `findByIdAndDelete`, schema, validation, indexes, `$regex`, `upsert`.
7. **Agla project khud se banayein** (chhota ho to bhi): jaise "Book List" ya "Todo App" — isi architecture (React + Express + MongoDB) mein, AI ko sirf tab poochein jab phans jayein. Khud likhne se hi cheez yaad hoti hai.
8. **Git:** feature branch, commit messages, `.gitignore`, `git diff`, `git revert`.

---

## Aaj Ka Takeaway (Sirf 5 Lines)

1. Ek web app = **Frontend (dikhana) + Backend (rules/kaam) + Database (data)**, teen alag programs, HTTP se baat karte hain.
2. Har request ka safar: **UI → service → HTTP → route → controller → model → MongoDB → JSON → state → UI**.
3. **Status codes** batate hain kya hua: `2xx` theek, `4xx` request mein masla, `5xx` server/database ka masla.
4. **State** badalne se React UI badalti hai; koi fake data nahi — sab API se aata hai.
5. **Validation dono taraf** hoti hai, aur **asli bharosa** backend + database (unique index) par hai. Aap khud test, curl aur MongoDB query se isay verify kar sakte hain.

> Agar aap ne Section 14 ke exercises kar liye hain, to aaj aap ne 3 asli cheezein seekh li hain: **apna project chala kar API dekhna**, **code mein message badal kar uska asar dekhna**, aur **test/DB se verify karna**. Yeh kisi bhi AI ke bataye hue step se barh kar hai — yeh aap ki apni learning hai.

---

### Iss file ke ilawa project mein aur kya parhein?

| File | Kya milega |
| --- | --- |
| `README.md` | Poori project documentation (setup, API, validation, troubleshooting) |
| `PROJECT_GUIDE.md` | Technologies, use cases aur run commands ka khulasa |
| `docs/API_DOCUMENTATION.md` | Har endpoint ke request/response examples |
| `docs/DATABASE_SETUP.md` | MongoDB setup, schema, 10 demo records, verification queries |
| `docs/FINAL_VERIFICATION.md` | Asli test results ka record |
| `docs/SCREENSHOTS.md` | Screenshots ki list + manual checklists |
