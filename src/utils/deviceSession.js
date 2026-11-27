const IP_KEY = 'kanemwaste_device_ip';
const SNAP_KEY = 'kanemwaste_snapsort_history';
const ECO_KEY = 'kanemwaste_ecoai_history';

const DEFAULT_ECO_MESSAGES = [
  { id: 1, type: 'bot', text: "Hello! I'm Eco-AI. How can I help you recycle today?" },
];

async function fetchDeviceIp() {
  try {
    const res = await fetch('https://api.ipify.org?format=json', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.ip || null;
  } catch {
    return null;
  }
}

function safeParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('Could not persist chat history:', err);
  }
}

/** Clears chat histories when the device public IP changes. */
export async function syncDeviceSession() {
  const currentIp = await fetchDeviceIp();
  if (!currentIp) return;

  const storedIp = localStorage.getItem(IP_KEY);
  if (storedIp && storedIp !== currentIp) {
    localStorage.removeItem(SNAP_KEY);
    localStorage.removeItem(ECO_KEY);
  }
  localStorage.setItem(IP_KEY, currentIp);
}

export function loadSnapSortHistory() {
  return safeParse(localStorage.getItem(SNAP_KEY), {
    messages: [],
    latestAnalysis: null,
  });
}

export function saveSnapSortHistory({ messages, latestAnalysis }) {
  safeWrite(SNAP_KEY, { messages, latestAnalysis });
}

export function loadEcoAiHistory() {
  const stored = safeParse(localStorage.getItem(ECO_KEY), null);
  if (!stored?.messages?.length) return DEFAULT_ECO_MESSAGES;
  return stored.messages;
}

export function saveEcoAiHistory(messages) {
  safeWrite(ECO_KEY, { messages });
}

export { DEFAULT_ECO_MESSAGES };
