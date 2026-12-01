/* ============================================================================
   MASTER LEAGUE ENGINE — IndexedDB + Image Compression + .DAT Blob Export
   Supporta 300+ allenatori senza saturare localStorage
   ============================================================================ */

const DB_NAME = 'MasterLeagueProDB';
const DB_VERSION = 1;

const DEFAULT_CLUB = {
  clubName: 'FC United',
  managerName: 'Mister',
  season: '2019-2020',
  transferBudget: 50000000,
  wageBudget: 15000000,
  clubRanking: 150,
  teamStrength: 3, // 1 - 5
  currentCoach: null,
  history: []
};

// Placeholder leggeri SVG (zero peso in memoria)
const SVG_CONTRACT_PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240" viewBox="0 0 400 240">
    <rect width="400" height="240" fill="#1e293b"/>
    <rect x="24" y="20" width="352" height="200" rx="8" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
    <text x="200" y="65" fill="#38bdf8" font-family="sans-serif" font-size="18" font-weight="bold" text-anchor="middle">CONTRATTO UFFICIALE</text>
    <line x1="60" y1="90" x2="340" y2="90" stroke="#334155" stroke-width="2"/>
    <line x1="60" y1="120" x2="300" y2="120" stroke="#334155" stroke-width="2"/>
    <line x1="60" y1="150" x2="320" y2="150" stroke="#334155" stroke-width="2"/>
    <circle cx="310" cy="180" r="18" fill="#16a34a" opacity="0.7"/>
  </svg>`
);

const SVG_TACTIC_PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240" viewBox="0 0 400 240">
    <rect width="400" height="240" fill="#064e3b"/>
    <rect x="20" y="16" width="360" height="208" fill="none" stroke="#a7f3d0" stroke-width="2"/>
    <line x1="200" y1="16" x2="200" y2="224" stroke="#a7f3d0" stroke-width="2"/>
    <circle cx="200" cy="120" r="32" fill="none" stroke="#a7f3d0" stroke-width="2"/>
    <text x="200" y="125" fill="#ffffff" font-family="sans-serif" font-size="16" font-weight="bold" text-anchor="middle">LAVAGNA TATTICA</text>
  </svg>`
);

// --- 1. Apertura IndexedDB ---
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('state')) db.createObjectStore('state');
      if (!db.objectStoreNames.contains('savedLeagues')) db.createObjectStore('savedLeagues', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('savedLists')) db.createObjectStore('savedLists', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbGet(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbPut(storeName, value, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = key !== undefined ? store.put(value, key) : store.put(value);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

async function dbGetAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function dbDelete(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

// --- 2. Stato Corrente (Club + Lista Allenatori) ---
async function getClub() {
  const c = await dbGet('state', 'club');
  return c ? { ...DEFAULT_CLUB, ...c } : { ...DEFAULT_CLUB };
}

async function saveClub(club) {
  await dbPut('state', club, 'club');
}

async function getCoaches() {
  const list = await dbGet('state', 'coaches');
  return Array.isArray(list) ? list : [];
}

async function saveCoaches(list) {
  await dbPut('state', list, 'coaches');
}

// --- 3. Compressione Immagini per 300+ Allenatori ---
function compressImageFile(file, maxWidth = 640, quality = 0.68) {
  return new Promise((resolve) => {
    if (!file) return resolve('');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        // Output leggero ~30-50 KB anche partendo da foto 4K da 8 MB
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve('');
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// --- 4. Cifratura leggera Password ---
function xorCipher(text, pass) {
  if (!text || !pass) return text || '';
  let out = '';
  for (let i = 0; i < text.length; i++) {
    out += String.fromCharCode(text.charCodeAt(i) ^ pass.charCodeAt(i % pass.length));
  }
  return out;
}

function protectString(plain, pass) {
  if (!plain || !pass) return plain || '';
  return 'ENC::' + btoa(unescape(encodeURIComponent(xorCipher(plain, pass))));
}

function unprotectString(cipher, pass) {
  if (!cipher) return '';
  if (!cipher.startsWith('ENC::')) return cipher;
  try {
    const raw = decodeURIComponent(escape(atob(cipher.slice(5))));
    return xorCipher(raw, pass);
  } catch {
    return '';
  }
}

// --- 5. Regole Ranking e Forza Squadra ---
function isClubRankingIncluded(clubRank, coachMinRank, coachMaxRank) {
  const c = Number(clubRank) || 0;
  const min = Number(coachMinRank) || 1;
  const max = Number(coachMaxRank) || 9999;
  return c >= min && c <= max;
}

function isAvailableToNegotiate(clubStrength, coachMinStrength) {
  return (Number(clubStrength) || 1) >= (Number(coachMinStrength) || 1);
}

function formatMoney(val) {
  return '€ ' + Math.round(Number(val) || 0).toLocaleString('it-IT');
}

// --- 6. Esportazione / Importazione .DAT senza limiti di dimensione (Blob) ---
function downloadDatFile(filename, payloadObj) {
  const jsonStr = JSON.stringify(payloadObj);
  const blob = new Blob([jsonStr], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.dat') ? filename : filename + '.dat';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 200);
}

function readDatFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        resolve(JSON.parse(e.target.result));
      } catch (err) {
        reject(new Error('File .DAT non valido o corrotto.'));
      }
    };
    reader.onerror = () => reject(new Error('Errore nella lettura del file.'));
    reader.readAsText(file);
  });
}