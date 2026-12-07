/**
 * Motor de Memória Permanente do Reels Lab
 * - Persistência automática no dispositivo via IndexedDB (com espelho em localStorage para configurações)
 * - Suporte a múltiplos perfis de criadores, pastas de séries, episódios, capas 9:16 e planejador
 * - Sincronização opcional e 100% gratuita com Google Drive via Google Apps Script
 */

const DB_NAME = 'ReelsLabDB';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const STATE_KEY = 'primary_state';
const FALLBACK_LS_KEY = 'reels_lab_fallback_v1';

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultState() {
  const creatorId = 'creator_default';
  const serie1Id = 'serie_default_1';
  const serie2Id = 'serie_default_2';

  return {
    version: 3,
    settings: {
      geminiKey: '',
      geminiModel: 'gemini-4-hydrogen',
      autoRouteModel: true,
      apiTier: 'free',
      theme: 'light',
      driveWebhookUrl: '',
      lastDriveSync: null,
      driveFolderUrl: ''
    },
    activeCreatorId: creatorId,
    creators: [
      {
        id: creatorId,
        name: 'Meu Perfil',
        handle: '@seuperfil',
        professionId: '',
        niche: '',
        positioning: '',
        targetGroupPrefix: 'A pessoa que',
        audience: '',
        pains: '',
        desires: '',
        objections: '',
        pronoun: 'você',
        tone: 'Calmo, claro, conversacional e direto ao ponto.',
        forbiddenWords: 'oi gente tudo bem, pulo do gato, fórmula mágica, alavancar, mindset, destravar, disruptivo, sinergia',
        product: '',
        manychatKeyword: '',
        brandColor: '#5E5CE6',
        visualStyle: '',
        referenceDocs: [],
        brandBriefing: '',
        driveWebhookUrl: '',
        driveOnlyActive: true,
        driveLastSync: null,
        driveFolderUrl: ''
      }
    ],
    series: [],
    episodes: [],
    schedule: {},
    hotTopicsCache: {},
    swipeFile: [],
    dailyEngagement: {}
  };
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB indisponível'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadState() {
  try {
    const db = await openDB();
    const result = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (result && result.creators && result.creators.length > 0) {
      return mergeDefaults(result);
    }
  } catch (err) {
    console.warn('Fallback para localStorage ao carregar:', err);
  }

  try {
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    if (raw) {
      return mergeDefaults(JSON.parse(raw));
    }
  } catch (_) {}

  const fresh = createDefaultState();
  await saveState(fresh);
  return fresh;
}

function mergeDefaults(loaded) {
  const def = createDefaultState();
  const mergedSettings = { ...def.settings, ...(loaded.settings || {}) };
  // Migrate deprecated/orchestrator model IDs saved in browser storage to fixed Gemini 4 models
  if (!mergedSettings.geminiModel || mergedSettings.geminiModel === 'auto-gemini-4' || /gemini-2\.|gemini-3\.8-flash-lite|gemini-3\.8-pro|gemini-flash-lite-latest/i.test(mergedSettings.geminiModel)) {
    mergedSettings.geminiModel = 'gemini-4-hydrogen';
  } else if (mergedSettings.geminiModel === 'auto-gemini-4-pro') {
    mergedSettings.geminiModel = 'gemini-4-neon';
  }
  if (mergedSettings.theme !== 'light' && mergedSettings.theme !== 'dark') {
    mergedSettings.theme = 'light';
  }
  mergedSettings.autoRouteModel = mergedSettings.autoRouteModel !== false;

  const creators = Array.isArray(loaded.creators) && loaded.creators.length ? loaded.creators : def.creators;
  // Migrate global Drive URL onto the first profile once so secondary profiles stay isolated
  if (mergedSettings.driveWebhookUrl && creators[0] && !creators[0].driveWebhookUrl && creators.every((c) => !c.driveWebhookUrl)) {
    creators[0] = {
      ...creators[0],
      driveWebhookUrl: mergedSettings.driveWebhookUrl,
      driveLastSync: mergedSettings.lastDriveSync || null,
      driveFolderUrl: mergedSettings.driveFolderUrl || '',
      driveOnlyActive: creators[0].driveOnlyActive !== false
    };
  }

  return {
    ...def,
    ...loaded,
    settings: mergedSettings,
    creators: creators.map((c) => ({
      ...c,
      referenceDocs: Array.isArray(c.referenceDocs) ? c.referenceDocs : [],
      brandBriefing: typeof c.brandBriefing === 'string' ? c.brandBriefing : '',
      driveOnlyActive: c.driveOnlyActive !== false
    })),
    series: Array.isArray(loaded.series) ? loaded.series : def.series,
    episodes: Array.isArray(loaded.episodes) ? loaded.episodes : def.episodes,
    schedule: loaded.schedule || def.schedule,
    hotTopicsCache: loaded.hotTopicsCache || {},
    swipeFile: Array.isArray(loaded.swipeFile) ? loaded.swipeFile : [],
    dailyEngagement: (loaded.dailyEngagement && typeof loaded.dailyEngagement === 'object') ? loaded.dailyEngagement : {}
  };
}

export function getEffectiveDriveWebhook(state, creator) {
  if (!state) return '';
  if (creator && creator.driveWebhookUrl) return creator.driveWebhookUrl.trim();
  // Global URL applies as fallback only for the primary creator so extra accounts don't collide
  const firstId = state.creators?.[0]?.id;
  if (!creator || creator.id === firstId) {
    return (state.settings?.driveWebhookUrl || '').trim();
  }
  return '';
}

export function buildFilteredDriveState(state, creatorId, onlyActive = true) {
  if (!onlyActive || !creatorId) return state;
  const creator = (state.creators || []).find((c) => c.id === creatorId);
  if (!creator) return state;

  return {
    ...state,
    activeCreatorId: creatorId,
    creators: [creator],
    series: (state.series || []).filter((s) => s.creatorId === creatorId),
    episodes: (state.episodes || []).filter((e) => e.creatorId === creatorId),
    schedule: state.schedule?.[creatorId] ? { [creatorId]: state.schedule[creatorId] } : {},
    hotTopicsCache: state.hotTopicsCache?.[creatorId] ? { [creatorId]: state.hotTopicsCache[creatorId] } : {}
  };
}

export function mergeDriveBackupState(currentState, loadedState, activeCreatorId, onlyActive = true) {
  if (!loadedState || !Array.isArray(loadedState.creators) || !loadedState.creators.length) {
    return currentState;
  }

  // Single-profile restore keeps other local profiles intact
  if (onlyActive && loadedState.creators.length === 1 && (currentState.creators || []).length > 1) {
    const incomingCreator = loadedState.creators[0];
    const targetId = currentState.creators.some((c) => c.id === incomingCreator.id)
      ? incomingCreator.id
      : (activeCreatorId || incomingCreator.id);

    const updatedCreator = {
      ...incomingCreator,
      id: targetId,
      referenceDocs: Array.isArray(incomingCreator.referenceDocs) ? incomingCreator.referenceDocs : [],
      brandBriefing: typeof incomingCreator.brandBriefing === 'string' ? incomingCreator.brandBriefing : ''
    };
    const creators = currentState.creators.some((c) => c.id === targetId)
      ? currentState.creators.map((c) => (c.id === targetId ? updatedCreator : c))
      : [...currentState.creators, updatedCreator];

    const series = [
      ...(currentState.series || []).filter((s) => s.creatorId !== targetId),
      ...(loadedState.series || []).map((s) => ({ ...s, creatorId: targetId }))
    ];
    const episodes = [
      ...(currentState.episodes || []).filter((e) => e.creatorId !== targetId),
      ...(loadedState.episodes || []).map((e) => ({ ...e, creatorId: targetId }))
    ];
    const schedule = { ...(currentState.schedule || {}) };
    if (loadedState.schedule?.[incomingCreator.id]) {
      schedule[targetId] = loadedState.schedule[incomingCreator.id];
    }
    const hotTopicsCache = { ...(currentState.hotTopicsCache || {}) };
    if (loadedState.hotTopicsCache?.[incomingCreator.id]) {
      hotTopicsCache[targetId] = loadedState.hotTopicsCache[incomingCreator.id];
    }

    return mergeDefaults({
      ...currentState,
      activeCreatorId: targetId,
      creators,
      series,
      episodes,
      schedule,
      hotTopicsCache
    });
  }

  const merged = mergeDefaults(loadedState);
  const localActive = (currentState?.creators || []).find((c) => c.id === (activeCreatorId || currentState?.activeCreatorId));
  const localWasEmpty = !localActive || (!localActive.niche && !localActive.brandBriefing && !(localActive.referenceDocs?.length));
  if (localWasEmpty && merged.creators.length > 1) {
    const richest = merged.creators.find((c) => (c.referenceDocs?.length || 0) > 0 || Boolean((c.brandBriefing || '').trim()))
      || merged.creators.find((c) => Boolean((c.niche || '').trim()));
    if (richest) {
      merged.activeCreatorId = richest.id;
    }
  }
  return merged;
}

const CREATOR_FIELD_MAP = { pain: 'pains', desire: 'desires', objection: 'objections' };

export function parseCreatorFieldItems(rawText, kind = 'pain') {
  const txt = String(rawText || '').trim();
  if (!txt) return [];
  const splitter = kind === 'objection' ? /[,;\n]+/ : /\n+/;
  return txt
    .split(splitter)
    .map((line) => line.trim().replace(/^\d+[\.\)\-\s]+/, '').trim().replace(/^["'“”]+|["'“”]+$/g, '').trim())
    .filter(Boolean);
}

export function addCreatorFieldItem(creator, kind, value) {
  const field = CREATOR_FIELD_MAP[kind];
  const clean = String(value || '').trim();
  if (!creator || !field || !clean) return false;

  const existing = parseCreatorFieldItems(creator[field], kind);
  if (existing.some((item) => item.toLowerCase() === clean.toLowerCase())) {
    return false;
  }
  const next = [...existing, clean];
  creator[field] = kind === 'objection'
    ? next.map((s) => `"${s}"`).join(', ')
    : next.map((s, i) => `${i + 1}. ${s}`).join('\n');
  return true;
}

export function removeCreatorFieldItem(creator, kind, value) {
  const field = CREATOR_FIELD_MAP[kind];
  const target = String(value || '').trim().toLowerCase();
  if (!creator || !field || !target) return false;

  const existing = parseCreatorFieldItems(creator[field], kind);
  const filtered = existing.filter((item) => item.toLowerCase() !== target);
  if (filtered.length === existing.length) return false;

  creator[field] = kind === 'objection'
    ? filtered.map((s) => `"${s}"`).join(', ')
    : filtered.map((s, i) => `${i + 1}. ${s}`).join('\n');
  return true;
}

export async function saveState(state) {
  // Always mirror lightweight version / full state safely
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, STATE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('Erro ao salvar no IndexedDB, tentando localStorage:', err);
  }

  try {
    localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(state));
  } catch (quotaErr) {
    // If coverDataUrl images exceed localStorage 5MB limit, IndexedDB already saved them!
    // Save a lightweight metadata copy in localStorage just in case.
    try {
      const light = {
        ...state,
        episodes: (state.episodes || []).map((ep) => ({
          ...ep,
          coverDataUrl: '',
          coverBgDataUrl: ''
        }))
      };
      localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(light));
    } catch (_) {}
  }
}

export function exportBackupJson(state) {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const date = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `reels-lab-backup-${date}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function upsertImportedProfile(currentState, profileBundle, { driveWebhookUrl = '' } = {}) {
  const incomingCreator = profileBundle?.creator;
  if (!incomingCreator || !incomingCreator.id) {
    throw new Error('Perfil recebido do Google Drive está incompleto ou inválido.');
  }

  const targetId = incomingCreator.id;
  const restoredCreator = {
    ...incomingCreator,
    driveWebhookUrl: incomingCreator.driveWebhookUrl || driveWebhookUrl || ''
  };

  const creators = Array.isArray(currentState?.creators) ? [...currentState.creators] : [];
  const existsIdx = creators.findIndex((c) => c.id === targetId);
  if (existsIdx >= 0) {
    creators[existsIdx] = restoredCreator;
  } else {
    creators.push(restoredCreator);
  }

  const incomingSeries = Array.isArray(profileBundle.series)
    ? profileBundle.series.map((s) => ({ ...s, creatorId: targetId }))
    : [];
  const incomingEpisodes = Array.isArray(profileBundle.episodes)
    ? profileBundle.episodes.map((ep) => ({ ...ep, creatorId: targetId }))
    : [];

  const series = [
    ...(currentState?.series || []).filter((s) => s.creatorId !== targetId),
    ...incomingSeries
  ];
  const episodes = [
    ...(currentState?.episodes || []).filter((e) => e.creatorId !== targetId),
    ...incomingEpisodes
  ];

  const schedule = { ...(currentState?.schedule || {}) };
  if (profileBundle.schedule?.[targetId]) {
    schedule[targetId] = profileBundle.schedule[targetId];
  } else if (profileBundle.schedule && !Object.keys(profileBundle.schedule).length) {
    delete schedule[targetId];
  }

  const hotTopicsCache = { ...(currentState?.hotTopicsCache || {}) };
  if (profileBundle.hotTopicsCache?.[targetId]) {
    hotTopicsCache[targetId] = profileBundle.hotTopicsCache[targetId];
  }

  return mergeDefaults({
    ...(currentState || {}),
    activeCreatorId: targetId,
    creators,
    series,
    episodes,
    schedule,
    hotTopicsCache
  });
}

export function removeCreatorFromState(currentState, creatorId) {
  const existing = Array.isArray(currentState?.creators) ? currentState.creators : [];
  if (!creatorId || existing.length <= 1 || !existing.some((c) => c.id === creatorId)) {
    return currentState;
  }
  const remainingCreators = existing.filter((c) => c.id !== creatorId);
  const schedule = { ...(currentState.schedule || {}) };
  delete schedule[creatorId];
  const hotTopicsCache = { ...(currentState.hotTopicsCache || {}) };
  delete hotTopicsCache[creatorId];

  const nextActiveId = currentState.activeCreatorId === creatorId
    ? remainingCreators[0].id
    : currentState.activeCreatorId;

  return {
    ...currentState,
    activeCreatorId: nextActiveId,
    creators: remainingCreators,
    series: (currentState.series || []).filter((s) => s.creatorId !== creatorId),
    episodes: (currentState.episodes || []).filter((e) => e.creatorId !== creatorId),
    schedule,
    hotTopicsCache
  };
}

export async function syncToGoogleDrive(state, webhookUrl, options = {}) {
  if (!webhookUrl || !webhookUrl.startsWith('http')) {
    throw new Error('URL do Web App do Google Apps Script inválida.');
  }

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'sync',
      exportReadableFiles: true,
      mergeProfiles: options.mergeProfiles !== false,
      state
    })
  });

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('O Google Drive respondeu em formato inesperado. Verifique se o Apps Script foi implantado como "Qualquer pessoa".');
  }

  if (!json.ok) {
    throw new Error(json.error || 'Falha ao sincronizar com o Google Drive.');
  }
  return json;
}

export async function loadFromGoogleDrive(webhookUrl) {
  if (!webhookUrl || !webhookUrl.startsWith('http')) {
    throw new Error('URL do Web App do Google Apps Script inválida.');
  }

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'load' })
  });

  const text = await res.text();
  const json = JSON.parse(text);
  if (!json.ok) {
    throw new Error(json.error || 'Falha ao carregar do Google Drive.');
  }
  return json;
}

async function callDriveProfileAction(webhookUrl, payload) {
  if (!webhookUrl || !webhookUrl.startsWith('http')) {
    throw new Error('URL do Web App do Google Apps Script inválida.');
  }
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Resposta inesperada do Google Apps Script. Verifique se implantou como "Qualquer pessoa".');
  }
  if (!json.ok) {
    if (/ação desconhecida|unknown action/i.test(json.error || '')) {
      throw new Error('Atualize o arquivo google-apps-script.gs para a versão v13 e publique "Nova versão" no Apps Script.');
    }
    throw new Error(json.error || 'Erro ao comunicar com o Google Drive.');
  }
  return json;
}

export async function listDriveProfiles(webhookUrl) {
  const json = await callDriveProfileAction(webhookUrl, { action: 'list_profiles' });
  if (!Array.isArray(json.profiles)) {
    throw new Error('Seu Google Apps Script está desatualizado. Cole o novo google-apps-script.gs v13 e publique "Nova versão".');
  }
  return json.profiles;
}

export async function loadDriveProfile(webhookUrl, creatorId) {
  if (!creatorId) throw new Error('ID do perfil não informado.');
  return callDriveProfileAction(webhookUrl, { action: 'load_profile', creatorId });
}

export async function deleteDriveProfile(webhookUrl, { creatorId, creatorName = '', deleteReadableFolder = true } = {}) {
  if (!creatorId) throw new Error('ID do perfil não informado.');
  return callDriveProfileAction(webhookUrl, {
    action: 'delete_profile',
    creatorId,
    creatorName,
    deleteReadableFolder
  });
}
