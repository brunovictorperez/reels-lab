import { SERIES_MODELS, VIRAL_CODE, PROFESSIONS, EXTRA_1_FAQ } from './data-professions.js?v=20';
import {
  uid,
  loadState,
  saveState,
  exportBackupJson,
  syncToGoogleDrive,
  loadFromGoogleDrive,
  getEffectiveDriveWebhook,
  buildFilteredDriveState,
  mergeDriveBackupState,
  upsertImportedProfile,
  removeCreatorFromState,
  listDriveProfiles,
  loadDriveProfile,
  deleteDriveProfile,
  parseCreatorFieldItems,
  addCreatorFieldItem,
  removeCreatorFieldItem
} from './storage.js?v=20';
import {
  resolveSelectedModel,
  formatModelDisplayName,
  getRateLimitDashboard,
  clearRateLimitUsage,
  probeModelAvailability,
  syncAvailableModelsForKey,
  probeAllModelsAvailability,
  GOOGLE_NEWS_CATEGORIES,
  inferCreatorDefaultCategory,
  fetchGoogleNewsPortal,
  fetchGoogleNewsAllCategories,
  generateAnglesFromSelectedNews,
  X_TREND_DAY_FILTERS,
  fetchBrazilXTrends,
  generateAnglesFromXTrends,
  detectBestSeriesModelId,
  formatTrendDate,
  generateCompleteEpisode,
  generateSeriesIdeas,
  searchHotTopics,
  analyzeScript,
  generateCoverBackground,
  generateCreatorDnaQuickFill,
  listAvailableApiModels,
  generateCarouselSlides,
  generateStoriesSequence,
  generateEngagementPack,
  repurposeLongContent,
  auditInstagramProfile,
  auditInstagramInsights,
  searchXTopicTrends,
  extractTextFromUploadedFile,
  synthesizeBrandBriefing
} from './gemini.js?v=20';
import {
  HOOK_FORMULAS,
  scoreHookPtBr,
  humanizeTextPtBr,
  detectHumanScorePtBr,
  analyzeBeatsOptional,
  stripScriptForTeleprompter,
  lintCaptionPtBr,
  renderCarouselSlideCanvas
} from './ig-agent.js?v=20';
import {
  COVER_TEMPLATES,
  COVER_FONTS,
  getTemplateDefaultStyle,
  renderCoverCanvas,
  renderCleanCoverExport,
  saveCoverImage,
  triggerBlobDownload
} from './cover-studio.js?v=20';

let state = null;
let currentEditingEpisodeId = null;
let currentCoverBgDataUrl = '';
let lastAnalysisOriginalScript = '';
let lastAnalysisImprovedScript = '';
let lastCoverExportFallback = null;
const expandedSeriesIds = new Set();
const expandedEpisodeIds = new Set();
const openMoveEpisodeIds = new Set();
const selectedPortalArticlesMap = new Map();
const portalCategoryCache = new Map();
let activePortalCategory = 'brasil';
let activePortalSubCategory = 'todas';
let activePortalDateFilter = 'any';
let activePortalSearchQuery = '';
let currentAttachedNews = null;
let driveProfilesCache = [];
let activeRadarPortalMode = 'google';
let activeXDayFilter = 'all';
let xTrendsCache = { items: [], days: [], fetchedFrom: '', fetchedAt: '' };
let xSearchResults = null;
const selectedXTrendIds = new Set();

// Carousel 4:5 builder state
let currentCarouselSlides = [];
let activeCarouselSlideIdx = 0;

// Rate Limit live auto-refresh state
let rateLimitRefreshTimer = null;
let cachedApiKeyModels = null;

// Cover Studio advanced formatting state
let coverGlobalStyle = getTemplateDefaultStyle('apple_light', '#8B5CF6');
let coverBadgeStyle = {
  color: coverGlobalStyle.badgeColor,
  opacity: coverGlobalStyle.badgeOpacity,
  textColor: coverGlobalStyle.badgeTextColor
};
let coverHeadlineSpans = [];
let activeCoverSelection = null;
let coverColorManuallyEdited = false;

// Teleprompter state
let tpInterval = null;
let tpFsInterval = null;

// ============================================================================
// INITIALIZATION
// ============================================================================

document.addEventListener('DOMContentLoaded', async () => {
  registerServiceWorker();
  state = await loadState();
  applyTheme(state.settings.theme || 'light');

  populateStaticSelects();
  wireThemeToggle();
  wireNavigation();
  wireModals();
  wireCreatorTab();
  wireRadarTab();
  wireFactoryTab();
  wireClubAndTeleprompter();
  wireLibraryTab();
  wirePlannerTab();
  wireIgAgentFeatures();

  refreshAllUI();

  // Load latest episode of active creator into factory if available
  const activeEp = getCreatorEpisodes()[0];
  if (activeEp) {
    loadEpisodeIntoFactory(activeEp);
  } else {
    const firstSeries = getCreatorSeries()[0];
    if (firstSeries) {
      document.getElementById('f_seriesSelect').value = firstSeries.id;
      document.getElementById('f_modelSelect').value = firstSeries.modelId || 'serie_01';
      document.getElementById('cov_seriesLabel').value = firstSeries.name;
      updateModelRuleHint();
    }
    renderSeriesPartsStrip();
    renderCoverWordChips();
    renderCoverSelectionPanel();
    await updateCoverPreview();
  }

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      updateCoverPreview();
    }).catch(() => {});
  }
});

function applyTheme(theme) {
  const mode = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', mode);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', mode === 'dark' ? '#000000' : '#F5F5F7');
  }
  const icon = document.getElementById('themeToggleIcon');
  const label = document.getElementById('themeToggleLabel');
  if (icon && label) {
    if (mode === 'dark') {
      icon.textContent = '☀';
      label.textContent = 'Claro';
    } else {
      icon.textContent = '☾';
      label.textContent = 'Escuro';
    }
  }
  const tplSel = document.getElementById('cov_template');
  if (tplSel && (tplSel.value === 'apple_light' || tplSel.value === 'apple_dark')) {
    const nextTpl = mode === 'dark' ? 'apple_dark' : 'apple_light';
    tplSel.value = nextTpl;
    applyCoverTemplateDefaults(nextTpl, { preserveSpans: true });
    updateCoverPreview();
  }
}

function wireThemeToggle() {
  document.getElementById('themeToggleBtn').addEventListener('click', async () => {
    const next = (state.settings.theme || 'light') === 'light' ? 'dark' : 'light';
    state.settings.theme = next;
    applyTheme(next);
    await persist();
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

async function persist() {
  await saveState(state);
  updateMemoryStats();
}

function getActiveCreator() {
  return state.creators.find((c) => c.id === state.activeCreatorId) || state.creators[0];
}

function getCreatorSeries() {
  const cId = getActiveCreator()?.id;
  return state.series.filter((s) => s.creatorId === cId);
}

function getCreatorEpisodes() {
  const cId = getActiveCreator()?.id;
  return state.episodes
    .filter((e) => e.creatorId === cId)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
}

function showToast(msg, type = 'info') {
  const box = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${type === 'ok' ? 'ok' : type === 'err' ? 'err' : ''}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4400);
}

function buildLoadingMarkup(statusText, useModelPrefix = true) {
  const hasKey = Boolean(state?.settings?.geminiKey);
  const modelName = hasKey && useModelPrefix ? formatModelDisplayName(state.settings.geminiModel) : '';
  let text = String(statusText || 'Carregando...');
  if (modelName) {
    if (text === modelName) {
      text = `${modelName} · Gerando...`;
    } else if (!text.includes(modelName)) {
      text = `${modelName} · ${text}`;
    }
  }
  return `<span class="ai-loading-inline"><span class="ai-spinner" aria-hidden="true"></span><span>${escapeHtml(text)}</span></span>`;
}

async function runWithStatusTicker(buttons, initialStatus, asyncFn, options = {}) {
  const list = (Array.isArray(buttons) ? buttons : [buttons]).filter(Boolean);
  const snapshots = list.map((b) => ({ el: b, html: b.innerHTML }));
  const useModelPrefix = options?.showModelName !== false;

  const renderLabel = (statusText) => {
    const html = buildLoadingMarkup(statusText, useModelPrefix);
    list.forEach((b) => {
      b.disabled = true;
      b.innerHTML = html;
    });
  };

  renderLabel(initialStatus);

  try {
    return await asyncFn((nextStatus) => {
      if (nextStatus) {
        renderLabel(nextStatus);
      }
    });
  } finally {
    snapshots.forEach(({ el, html }) => {
      el.disabled = false;
      el.innerHTML = html;
    });
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================================
// STATIC POPULATORS & NAVIGATION
// ============================================================================

function populateStaticSelects() {
  // Professions selector in Tab 1 and Quick Fill in Factory
  const profOptions = PROFESSIONS.map((p) => `<option value="${p.id}">${p.category} — ${p.name}</option>`).join('');
  document.getElementById('importProfessionSelect').innerHTML = profOptions;
  document.getElementById('qfProfSelect').innerHTML = profOptions;

  // Series Models in Factory
  const modelOptions = SERIES_MODELS.map((m) => `<option value="${m.id}">${m.code}: ${m.shortName}</option>`).join('');
  document.getElementById('f_modelSelect').innerHTML = modelOptions;
  document.getElementById('ns_model').innerHTML = modelOptions;

  // Funnel Stages & Viral Goals
  document.getElementById('f_funnelStage').innerHTML = VIRAL_CODE.funnelStages
    .map((f) => `<option value="${f.id}">${f.label}</option>`)
    .join('');
  document.getElementById('f_viralGoal').innerHTML = VIRAL_CODE.hierarchies
    .map((h) => `<option value="${h.id}">${h.label}</option>`)
    .join('');

  const tplSel = document.getElementById('cov_template');
  tplSel.innerHTML = COVER_TEMPLATES
    .map((t) => `<option value="${t.id}">${t.name}</option>`)
    .join('');
  const initialTpl = (state?.settings?.theme || 'light') === 'dark' ? 'apple_dark' : 'apple_light';
  tplSel.value = initialTpl;

  const fontSel = document.getElementById('cov_fontFamily');
  if (fontSel) {
    fontSel.innerHTML = COVER_FONTS
      .map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.label)}</option>`)
      .join('');
  }
  applyCoverTemplateDefaults(initialTpl, { preserveSpans: false });

  // Pre-record Checklist in Tab 4
  document.getElementById('preRecordChecklist').innerHTML = VIRAL_CODE.preRecordChecklist
    .map((item, idx) => `
      <label class="check-item">
        <input type="checkbox" id="chk_${idx}" />
        <span>${escapeHtml(item)}</span>
      </label>
    `).join('');
}

function wireNavigation() {
  const sidebar = document.getElementById('sidebar');
  document.getElementById('mobileMenuBtn').addEventListener('click', () => {
    sidebar.classList.toggle('open');
  });

  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
      sidebar.classList.remove('open');
    });
  });

  // Scoped subtabs (so Radar, Studio, Library and AI Modal subtabs work independently)
  document.querySelectorAll('.subtab[data-subtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const parent = btn.closest('.tab-panel, .modal-card');
      const targetId = btn.dataset.subtab;
      const bar = btn.closest('.subtabs');
      if (!parent || !targetId || !bar) return;
      bar.querySelectorAll('.subtab[data-subtab]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      Array.from(bar.querySelectorAll('.subtab[data-subtab]')).forEach((b) => {
        const panel = document.getElementById(b.dataset.subtab);
        if (panel) panel.classList.toggle('active', b.dataset.subtab === targetId);
      });
      if (targetId === 'out-cover') {
        renderCoverWordChips();
        updateCoverPreview();
      } else if (targetId === 'out-carousel') {
        renderCarouselPreview();
      } else if (targetId === 'lib-planner') {
        renderWeeklyGrid();
        renderDailyEngagementChecklist();
      } else if (targetId === 'lib-folders') {
        renderSeriesFolders();
        renderUnfiledEpisodes();
      } else if (targetId === 'ai-tab-limits') {
        refreshRateLimitDashboard({ syncApi: true });
      } else if (targetId === 'ai-tab-config') {
        stopRateLimitAutoRefresh();
      }
    });
  });

  // Copy buttons
  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = document.getElementById(btn.dataset.copy);
      if (!target) return;
      await copyText(target.value || target.textContent);
    });
  });
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text || '');
    showToast('Copiado para a área de transferência!', 'ok');
  } catch {
    showToast('Não foi possível copiar automaticamente — selecione e copie manualmente.', 'err');
  }
}

function activateSubtab(subtabId) {
  const btn = document.querySelector(`.subtab[data-subtab="${subtabId}"]`);
  if (btn) btn.click();
}

function switchTab(tabId, subtabId = null) {
  let resolvedTab = tabId;
  let resolvedSubtab = subtabId;
  if (tabId === 'tab-creator') {
    resolvedTab = 'tab-library';
    resolvedSubtab = resolvedSubtab || 'lib-creator';
  } else if (tabId === 'tab-club') {
    resolvedTab = 'tab-factory';
    resolvedSubtab = resolvedSubtab || 'out-club';
  } else if (tabId === 'tab-planner') {
    resolvedTab = 'tab-library';
    resolvedSubtab = resolvedSubtab || 'lib-planner';
  }

  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === resolvedTab);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === resolvedTab);
  });

  if (resolvedSubtab) {
    activateSubtab(resolvedSubtab);
  }

  if (resolvedTab === 'tab-library') {
    renderSeriesFolders();
    renderUnfiledEpisodes();
    renderWeeklyGrid();
    renderDailyEngagementChecklist();
  }
}

function refreshAllUI() {
  renderCreatorSelect();
  loadCreatorIntoForm();
  renderFactoryContextBar();
  renderFactorySeriesSelect();
  renderSeriesPartsStrip();
  renderQuickFillFactory();
  updateModelRuleHint();
  renderSeriesFolders();
  renderUnfiledEpisodes();
  renderCatalog();
  renderWeeklyGrid();
  renderDailyEngagementChecklist();
  renderFaqAccordion();
  renderCachedHotTopics();
  renderSwipeFile();
  updateStatusIndicators();
  updateMemoryStats();
}

function updateStatusIndicators() {
  const aiDot = document.getElementById('aiStatusDot');
  const aiText = document.getElementById('aiStatusText');
  if (state.settings.geminiKey) {
    aiDot.className = 'dot dot-ok';
    const shortEngine = formatModelDisplayName(state.settings.geminiModel).replace(/^Gemini\s+/i, '');
    aiText.textContent = `IA: ${shortEngine}`;
  } else {
    aiDot.className = 'dot dot-warn';
    aiText.textContent = 'IA: Local';
  }

  const activeCreator = getActiveCreator();
  const activeDriveUrl = getEffectiveDriveWebhook(state, activeCreator);
  const driveDot = document.getElementById('driveStatusDot');
  const driveText = document.getElementById('driveStatusText');
  if (activeDriveUrl) {
    driveDot.className = 'dot dot-ok';
    driveText.textContent = 'Drive Ativo';
  } else {
    driveDot.className = 'dot dot-local';
    driveText.textContent = 'Drive';
  }

  const syncInfo = document.getElementById('driveLastSyncInfo');
  const lastSync = activeCreator?.driveLastSync || state.settings.lastDriveSync;
  if (syncInfo) {
    syncInfo.textContent = lastSync ? `Última sincronização deste perfil: ${new Date(lastSync).toLocaleString('pt-BR')}` : '';
  }
}

function updateMemoryStats() {
  const cCount = state.creators.length;
  const sCount = state.series.length;
  const eCount = state.episodes.length;
  document.getElementById('memoryStatsText').textContent = `${cCount} perfil(is) • ${sCount} séries • ${eCount} episódios salvos`;
}

// ============================================================================
// MODALS: GEMINI AI & GOOGLE DRIVE / BACKUP
// ============================================================================

function wireModals() {
  document.querySelectorAll('[data-close]').forEach((el) => {
    el.addEventListener('click', () => {
      const targetId = el.dataset.close;
      document.getElementById(targetId).classList.add('hidden');
      if (targetId === 'aiModal') {
        stopRateLimitAutoRefresh();
      }
    });
  });

  document.getElementById('openAiModalBtn').addEventListener('click', () => {
    document.getElementById('m_geminiKey').value = state.settings.geminiKey || '';
    const modelSel = document.getElementById('m_geminiModel');
    const savedModel = resolveSelectedModel(state.settings.geminiModel);
    if (!Array.from(modelSel.options).some((o) => o.value === savedModel)) {
      const opt = document.createElement('option');
      opt.value = savedModel;
      opt.textContent = `${savedModel} (Personalizado)`;
      modelSel.appendChild(opt);
    }
    modelSel.value = savedModel;
    const autoEl = document.getElementById('m_autoRouteModel');
    if (autoEl) autoEl.checked = state.settings.autoRouteModel !== false;
    document.getElementById('apiModelsResultBox').classList.add('hidden');
    document.getElementById('aiModal').classList.remove('hidden');
    const limitsActive = document.getElementById('ai-tab-limits')?.classList.contains('active');
    if (limitsActive) {
      refreshRateLimitDashboard({ syncApi: true });
    } else {
      renderAiRateLimitTab();
    }
  });

  document.getElementById('rateLimitTierFreeBtn').addEventListener('click', async () => {
    state.settings.apiTier = 'free';
    await persist();
    renderAiRateLimitTab();
  });

  document.getElementById('rateLimitTierPaidBtn').addEventListener('click', async () => {
    state.settings.apiTier = 'tier1';
    await persist();
    renderAiRateLimitTab();
  });

  document.getElementById('resetRateLimitUsageBtn').addEventListener('click', () => {
    clearRateLimitUsage();
    renderAiRateLimitTab();
    showToast('Contadores locais de uso e limites zerados!', 'ok');
  });

  document.getElementById('probeAllRateLimitBtn').addEventListener('click', async () => {
    const key = document.getElementById('m_geminiKey')?.value.trim() || state.settings.geminiKey;
    if (!key) {
      showToast('Cole sua Gemini API Key na aba "⚙️ Chave & Motor" primeiro.', 'err');
      return;
    }
    if (document.getElementById('m_geminiKey')?.value.trim()) {
      state.settings.geminiKey = key;
      await persist();
    }
    const btn = document.getElementById('probeAllRateLimitBtn');
    const tier = state?.settings?.apiTier === 'tier1' ? 'tier1' : 'free';
    const extraModels = Array.from(document.getElementById('m_geminiModel')?.options || []).map((o) => o.value);
    const snap = getRateLimitDashboard({
      selectedModel: document.getElementById('m_geminiModel')?.value || state?.settings?.geminiModel,
      tier,
      extraModels,
      availableApiModels: cachedApiKeyModels
    });
    const targetModels = snap.rows
      .filter((r) => tier === 'tier1' || Boolean(r.limits) || r.isSelected)
      .map((r) => r.id);

    try {
      const results = await runWithStatusTicker(
        btn,
        'Testando motores...',
        (onStatus) => probeAllModelsAvailability({
          apiKey: key,
          models: targetModels,
          onProgress: ({ index, total, modelName }) => {
            onStatus(`Testando ${index}/${total}: ${modelName}...`);
            renderAiRateLimitTab();
          }
        }),
        { showModelName: false }
      );
      renderAiRateLimitTab();
      const okCount = results.filter((r) => r.ok).length;
      showToast(`Verificação concluída: ${okCount}/${results.length} motor(es) respondendo normalmente.`, okCount > 0 ? 'ok' : 'err');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  document.getElementById('checkApiModelsBtn').addEventListener('click', async () => {
    const key = document.getElementById('m_geminiKey').value.trim();
    if (!key) {
      showToast('Cole sua Gemini API Key acima primeiro.', 'err');
      return;
    }
    state.settings.geminiKey = key;
    await persist();

    const btn = document.getElementById('checkApiModelsBtn');
    const resultBox = document.getElementById('apiModelsResultBox');
    try {
      const categorized = await runWithStatusTicker(btn, 'Consultando chave...', () => listAvailableApiModels(key), { showModelName: false });
      const groups = [
        { label: '⚡ Linha Gemini 4 (Recomendado)', items: categorized.gemini4 || [], selectable: true },
        { label: '✨ Linha Gemini 3', items: categorized.gemini3 || [], selectable: true },
        { label: '🎨 Geração de Imagem (Nano Banana)', items: categorized.image || [], selectable: false },
        { label: 'Outros modelos compatíveis', items: (categorized.other || []).slice(0, 6), selectable: true }
      ].filter((g) => g.items.length);

      resultBox.classList.remove('hidden');
      if (!groups.length) {
        resultBox.innerHTML = `<div class="muted-sm">Nenhum modelo encontrado nesta chave no momento.</div>`;
        return;
      }

      resultBox.innerHTML = `<div class="muted-xs mb-12"><strong>Modelos liberados na sua API agora</strong> (clique em um modelo de texto para selecionar):</div>` +
        groups.map((g) => `
          <div class="mb-12">
            <div class="muted-xs" style="font-weight:700;">${escapeHtml(g.label)}</div>
            <div class="model-pill-list">
              ${g.items.map((id) => g.selectable
                ? `<button type="button" class="model-pill pick-model-pill" data-model="${escapeHtml(id)}">${escapeHtml(id)}</button>`
                : `<span class="badge-pill">${escapeHtml(id)}</span>`
              ).join('')}
            </div>
          </div>
        `).join('');

      resultBox.querySelectorAll('.pick-model-pill').forEach((pBtn) => {
        pBtn.addEventListener('click', () => {
          const sel = document.getElementById('m_geminiModel');
          const id = pBtn.dataset.model;
          if (!Array.from(sel.options).some((o) => o.value === id)) {
            const opt = document.createElement('option');
            opt.value = id;
            opt.textContent = `${id} (Verificado na API)`;
            sel.appendChild(opt);
          }
          sel.value = id;
          showToast(`Modelo "${id}" selecionado! Clique em Salvar Chave IA.`, 'ok');
        });
      });
    } catch (err) {
      resultBox.classList.remove('hidden');
      resultBox.innerHTML = `<div class="muted-sm" style="color:var(--red);">Erro ao consultar chave: ${escapeHtml(err.message)}</div>`;
    }
  });

  document.getElementById('saveAiSettingsBtn').addEventListener('click', async () => {
    state.settings.geminiKey = document.getElementById('m_geminiKey').value.trim();
    state.settings.geminiModel = document.getElementById('m_geminiModel').value;
    const autoEl = document.getElementById('m_autoRouteModel');
    if (autoEl) state.settings.autoRouteModel = autoEl.checked;
    await persist();
    updateStatusIndicators();
    document.getElementById('aiModal').classList.add('hidden');
    showToast('Configurações do Google Gemini salvas!', 'ok');
  });

  document.getElementById('coverExportDirectDownloadBtn').addEventListener('click', () => {
    if (!lastCoverExportFallback) return;
    triggerBlobDownload(lastCoverExportFallback.blob, lastCoverExportFallback.dataUrl, lastCoverExportFallback.filename);
    showToast('Arquivo PNG baixado!', 'ok');
  });

  document.getElementById('openDriveModalBtn').addEventListener('click', () => {
    openDriveModalForActiveCreator();
  });

  document.getElementById('refreshDriveProfilesBtn').addEventListener('click', () => {
    loadAndRenderDriveProfiles({ silent: false });
  });

  document.getElementById('saveDriveUrlBtn').addEventListener('click', async () => {
    const active = getActiveCreator();
    const url = document.getElementById('m_driveUrl').value.trim();
    const onlyActive = document.getElementById('m_driveOnlyActiveCreator').checked;
    if (active) {
      active.driveWebhookUrl = url;
      active.driveOnlyActive = onlyActive;
      if (active.id === state.creators[0]?.id) {
        state.settings.driveWebhookUrl = url;
      }
    }
    await persist();
    updateStatusIndicators();
    showToast(`URL do Google Drive salva para "${active?.name || 'Perfil'}"!`, 'ok');
    if (url) {
      loadAndRenderDriveProfiles({ silent: true });
    }
  });

  document.getElementById('exportBackupBtn').addEventListener('click', () => {
    exportBackupJson(state);
    showToast('Backup .json baixado com sucesso!', 'ok');
  });

  document.getElementById('importBackupInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const imported = JSON.parse(txt);
      if (!imported.creators || !Array.isArray(imported.creators)) {
        throw new Error('Arquivo de backup inválido.');
      }
      state = imported;
      state.settings.geminiModel = resolveSelectedModel(state.settings?.geminiModel);
      applyTheme(state.settings?.theme || 'light');
      await persist();
      refreshAllUI();
      showToast('Backup restaurado com sucesso!', 'ok');
      document.getElementById('driveModal').classList.add('hidden');
    } catch (err) {
      showToast(err.message || 'Erro ao importar backup.', 'err');
    }
    e.target.value = '';
  });

  document.getElementById('syncDriveNowBtn').addEventListener('click', async () => {
    const active = syncFormToActiveCreator() || getActiveCreator();
    const url = document.getElementById('m_driveUrl').value.trim();
    const onlyActive = document.getElementById('m_driveOnlyActiveCreator').checked;
    if (active) {
      active.driveWebhookUrl = url;
      active.driveOnlyActive = onlyActive;
      if (active.id === state.creators[0]?.id) {
        state.settings.driveWebhookUrl = url;
      }
    }
    await persist();
    const btn = document.getElementById('syncDriveNowBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Sincronizando...';
    try {
      const payloadState = buildFilteredDriveState(state, active?.id, onlyActive);
      const res = await syncToGoogleDrive(payloadState, url);
      const syncedAt = res.syncedAt || new Date().toISOString();
      if (active) {
        active.driveLastSync = syncedAt;
        active.driveFolderUrl = res.folderUrl || '';
      }
      state.settings.lastDriveSync = syncedAt;
      state.settings.driveFolderUrl = res.folderUrl || '';
      await persist();
      updateStatusIndicators();
      loadAndRenderDriveProfiles({ silent: true });
      const defaultMsg = onlyActive
        ? `Perfil "${active?.name}" salvo no Google Drive (sincronização bidirecional ativa)!`
        : 'Salvo na pasta "Reels Lab - Studio" do Google Drive!';
      const msg = formatDriveSyncFeedback(res, active, defaultMsg);
      showToast(msg.text, msg.type);
    } catch (err) {
      showToast(err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '☁️ Salvar no Drive Agora';
    }
  });

  document.getElementById('loadDriveNowBtn').addEventListener('click', async () => {
    const active = getActiveCreator();
    const url = document.getElementById('m_driveUrl').value.trim();
    const onlyActive = document.getElementById('m_driveOnlyActiveCreator').checked;
    if (active) {
      active.driveWebhookUrl = url;
      active.driveOnlyActive = onlyActive;
    }
    await persist();
    const btn = document.getElementById('loadDriveNowBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Carregando...';
    try {
      const res = await loadFromGoogleDrive(url);
      if (!res.found || !res.data) {
        showToast('Nenhum backup encontrado neste Google Drive ainda.', 'err');
      } else {
        state = mergeDriveBackupState(state, res.data, active?.id, onlyActive);
        const updatedActive = getActiveCreator();
        if (updatedActive) {
          updatedActive.driveWebhookUrl = url;
          updatedActive.driveOnlyActive = onlyActive;
        }
        applyTheme(state.settings?.theme || 'light');
        await persist();
        refreshAllUI();
        const firstEp = getCreatorEpisodes()[0];
        if (firstEp) loadEpisodeIntoFactory(firstEp);
        else clearFactoryFields();
        const docsCount = updatedActive?.referenceDocs?.length || 0;
        const hasBriefing = Boolean((updatedActive?.brandBriefing || '').trim());
        const extra = [
          `Perfil: ${updatedActive?.name || 'Criador'}`,
          docsCount ? `${docsCount} doc(s)` : '',
          hasBriefing ? 'Diretriz ativa' : ''
        ].filter(Boolean).join(' • ');
        showToast(`Dados carregados do Drive! (${extra})`, 'ok');
      }
    } catch (err) {
      showToast(err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = '📥 Puxar do Drive';
    }
  });

  document.getElementById('copyAppsScriptBtn').addEventListener('click', async () => {
    try {
      const res = await fetch('./google-apps-script.gs');
      const code = await res.text();
      await copyText(code);
    } catch {
      showToast('Abra o arquivo google-apps-script.gs na pasta do projeto para copiar.', 'err');
    }
  });
}

function formatBrInt(n = 0) {
  return Math.round(Number(n) || 0).toLocaleString('pt-BR');
}

function formatBrPct(pct = 0) {
  const num = Number(pct) || 0;
  return `${num.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function formatCompactCount(n = 0) {
  const num = Number(n) || 0;
  if (num >= 1000000) return `${(num / 1000000).toFixed(num >= 10000000 ? 0 : 1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(num >= 10000 ? 0 : 1)}K`;
  return String(num);
}

function barColorClass(pct) {
  if (pct >= 90) return 'danger';
  if (pct >= 65) return 'warn';
  return '';
}

function stopRateLimitAutoRefresh() {
  if (rateLimitRefreshTimer) {
    clearInterval(rateLimitRefreshTimer);
    rateLimitRefreshTimer = null;
  }
}

function startRateLimitAutoRefresh() {
  stopRateLimitAutoRefresh();
  rateLimitRefreshTimer = setInterval(() => {
    const modal = document.getElementById('aiModal');
    const limitsTab = document.getElementById('ai-tab-limits');
    if (!modal || modal.classList.contains('hidden') || !limitsTab?.classList.contains('active')) {
      stopRateLimitAutoRefresh();
      return;
    }
    renderAiRateLimitTab();
  }, 5000);
}

async function refreshRateLimitDashboard({ syncApi = false } = {}) {
  renderAiRateLimitTab();
  startRateLimitAutoRefresh();

  if (!syncApi) return;
  const key = document.getElementById('m_geminiKey')?.value.trim() || state?.settings?.geminiKey;
  if (!key) return;

  const updatedBadge = document.getElementById('rateLimitUpdatedBadge');
  if (updatedBadge) {
    updatedBadge.innerHTML = `<span class="ai-loading-inline"><span class="ai-spinner" aria-hidden="true"></span><span>Sincronizando...</span></span>`;
  }
  try {
    const synced = await syncAvailableModelsForKey(key);
    if (Array.isArray(synced.textModels) && synced.textModels.length) {
      cachedApiKeyModels = synced.textModels;
    }
  } catch {
    // Mantém telemetria local se rede falhar
  } finally {
    renderAiRateLimitTab();
  }
}

function renderAiRateLimitTab() {
  const wrap = document.getElementById('rateLimitTableWrap');
  const resetBadge = document.getElementById('rateLimitResetBadge');
  const updatedBadge = document.getElementById('rateLimitUpdatedBadge');
  const freeBtn = document.getElementById('rateLimitTierFreeBtn');
  const paidBtn = document.getElementById('rateLimitTierPaidBtn');
  if (!wrap) return;

  const tier = state?.settings?.apiTier === 'tier1' ? 'tier1' : 'free';
  if (freeBtn) freeBtn.classList.toggle('active', tier === 'free');
  if (paidBtn) paidBtn.classList.toggle('active', tier === 'tier1');

  const extraModels = Array.from(document.getElementById('m_geminiModel')?.options || []).map((o) => o.value);
  const dashboard = getRateLimitDashboard({
    selectedModel: document.getElementById('m_geminiModel')?.value || state?.settings?.geminiModel,
    tier,
    extraModels,
    availableApiModels: cachedApiKeyModels
  });

  if (resetBadge) {
    const localClock = dashboard.reset.localResetTime ? ` (às ${dashboard.reset.localResetTime})` : '';
    resetBadge.textContent = `⏰ Renova em ${dashboard.reset.label}${localClock}`;
  }
  if (updatedBadge) {
    const nowStr = new Date(dashboard.updatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    updatedBadge.textContent = `Atualizado às ${nowStr}`;
  }

  wrap.innerHTML = `
    <table class="rate-limit-table rate-limit-table-simple">
      <thead>
        <tr>
          <th>Modelo</th>
          <th>RPD</th>
          <th style="width:150px;text-align:right;">Ação</th>
        </tr>
      </thead>
      <tbody>
        ${dashboard.rows.map((row) => {
          const limitNum = Number(row.rpdLimit) || 0;
          const usedNum = Number(row.rpdDisplayUsed ?? row.rpdUsed) || 0;
          const usedPrefix = row.rpdExceededOnServer ? '≥ ' : '';
          const barPct = limitNum > 0
            ? (row.isOverRpd ? 100 : (usedNum > 0 ? Math.max(8, row.rpdPct) : 0))
            : 0;
          const rpdText = `${usedPrefix}${formatBrInt(usedNum)} / ${formatBrInt(limitNum)}`;
          const statusChip = row.dailyBlocked
            ? `<span class="rl-status-pill blocked">Cota esgotada</span>`
            : limitNum === 0
              ? `<span class="rl-status-pill paid">Somente Pago</span>`
              : '';

          return `
            <tr class="${row.isSelected ? 'rl-row-active' : ''}">
              <td>
                <div class="rl-model-cell">
                  <div class="rl-model-name">
                    <span>${escapeHtml(row.name)}</span>
                    ${row.isSelected ? `<span class="badge-pill">✓ Em uso</span>` : ''}
                    ${statusChip}
                  </div>
                  <span class="muted-xs">${escapeHtml(row.id)}</span>
                </div>
              </td>
              <td>
                <div class="rl-google-rpd" title="${row.dailyBlocked ? `Cota diária esgotada — renova em ${dashboard.reset.label}` : `Restante hoje (local): ${formatBrInt(row.rpdRemaining)}`}">
                  <div class="rl-google-track">
                    <div class="rl-google-fill ${row.isOverRpd ? 'over' : ''}" style="width:${barPct}%"></div>
                  </div>
                  <span class="rl-google-count ${row.isOverRpd ? 'over' : ''}">${rpdText}</span>
                </div>
              </td>
              <td style="text-align:right;">
                <div class="rl-actions-cell" style="justify-content:flex-end;">
                  <button type="button" class="btn btn-secondary btn-xs rl-probe-btn" data-model="${escapeHtml(row.id)}">⚡ Testar</button>
                  ${row.isSelected
                    ? `<span class="muted-xs" style="font-weight:700;">Ativo</span>`
                    : `<button type="button" class="btn btn-primary btn-xs rl-use-btn" data-model="${escapeHtml(row.id)}">Usar</button>`}
                </div>
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;

  wrap.querySelectorAll('.rl-use-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextModel = btn.dataset.model;
      const sel = document.getElementById('m_geminiModel');
      if (sel) {
        if (!Array.from(sel.options).some((o) => o.value === nextModel)) {
          const opt = document.createElement('option');
          opt.value = nextModel;
          opt.textContent = formatModelDisplayName(nextModel);
          sel.appendChild(opt);
        }
        sel.value = nextModel;
      }
      state.settings.geminiModel = nextModel;
      await persist();
      updateStatusIndicators();
      renderAiRateLimitTab();
      showToast(`Motor oficial alterado para ${formatModelDisplayName(nextModel)}!`, 'ok');
    });
  });

  wrap.querySelectorAll('.rl-probe-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetModel = btn.dataset.model;
      const key = document.getElementById('m_geminiKey')?.value.trim() || state.settings.geminiKey;
      if (!key) {
        showToast('Cole sua Gemini API Key na aba "⚙️ Chave & Motor" primeiro.', 'err');
        return;
      }
      if (document.getElementById('m_geminiKey')?.value.trim()) {
        state.settings.geminiKey = key;
        await persist();
      }
      try {
        const res = await runWithStatusTicker(
          btn,
          'Testando...',
          () => probeModelAvailability({ apiKey: key, modelName: targetModel }),
          { showModelName: false }
        );
        renderAiRateLimitTab();
        showToast(res.message, res.ok ? 'ok' : 'err');
      } catch (err) {
        showToast(err.message, 'err');
      }
    });
  });
}

function getDriveModalUrl() {
  const modalUrl = document.getElementById('m_driveUrl')?.value.trim() || '';
  return modalUrl || getEffectiveDriveWebhook(state, getActiveCreator());
}

function openDriveModalForActiveCreator() {
  const active = getActiveCreator();
  const label = document.getElementById('driveProfileLabel');
  if (label) label.textContent = `${active?.name || 'Criador Ativo'} (${active?.handle || '@perfil'})`;
  const webhook = getEffectiveDriveWebhook(state, active);
  document.getElementById('m_driveUrl').value = webhook;
  document.getElementById('m_driveOnlyActiveCreator').checked = active?.driveOnlyActive !== false;
  updateStatusIndicators();
  document.getElementById('driveModal').classList.remove('hidden');
  if (webhook) {
    loadAndRenderDriveProfiles({ silent: true });
  } else {
    renderDriveProfilesList();
  }
}

async function loadAndRenderDriveProfiles({ silent = false } = {}) {
  const listEl = document.getElementById('driveProfilesList');
  const btn = document.getElementById('refreshDriveProfilesBtn');
  const webhook = getDriveModalUrl();
  if (!webhook) {
    driveProfilesCache = [];
    renderDriveProfilesList();
    if (!silent) {
      showToast('Cole a URL do Google Apps Script acima antes de listar os perfis do Drive.', 'err');
    }
    return;
  }

  if (listEl) {
    listEl.innerHTML = `<div class="sub-card"><span class="ai-loading-inline"><span class="ai-spinner" aria-hidden="true"></span><span>Consultando perfis salvos no Google Drive...</span></span></div>`;
  }

  try {
    driveProfilesCache = await runWithStatusTicker(
      btn,
      'Listando...',
      () => listDriveProfiles(webhook),
      { showModelName: false }
    );
    renderDriveProfilesList();
  } catch (err) {
    if (listEl) {
      listEl.innerHTML = `<div class="muted-sm" style="color:var(--red);">${escapeHtml(err.message)}</div>`;
    }
    if (!silent) showToast(err.message, 'err');
  }
}

function renderDriveProfilesList() {
  const listEl = document.getElementById('driveProfilesList');
  if (!listEl) return;
  const webhook = getDriveModalUrl();
  if (!webhook) {
    listEl.innerHTML = `<div class="muted-sm">Conecte a URL do Google Apps Script acima para listar, resgatar ou excluir perfis no Google Drive.</div>`;
    return;
  }

  if (!driveProfilesCache.length) {
    listEl.innerHTML = `<div class="muted-sm">Nenhum perfil salvo individualmente no Google Drive ainda. Clique em <strong>☁️ Salvar no Drive Agora</strong> para enviar o perfil ativo.</div>`;
    return;
  }

  listEl.innerHTML = driveProfilesCache.map((prof) => {
    const existsLocal = state.creators.some((c) => c.id === prof.id);
    const updatedText = prof.updatedAt ? formatTrendDate(prof.updatedAt) : 'Recente';
    return `
      <div class="drive-profile-row" data-id="${escapeHtml(prof.id)}">
        <div class="drive-profile-meta">
          <div class="drive-profile-title">
            <span>${escapeHtml(prof.name)}</span>
            <span class="muted-xs">${escapeHtml(prof.handle || 'sem @')}</span>
            <span class="badge-pill">${existsLocal ? '✓ No App e no Drive' : '☁️ Somente no Drive'}</span>
          </div>
          <div class="muted-xs">
            ${escapeHtml(prof.niche || 'Sem nicho')} • ${Number(prof.seriesCount || 0)} série(s) • ${Number(prof.episodesCount || 0)} roteiro(s)${Number(prof.docsCount || 0) ? ` • 📄 ${Number(prof.docsCount)} doc(s)` : ''}${prof.hasBriefing ? ' • 🧭 Diretriz' : ''} • 🕒 ${escapeHtml(updatedText)}
          </div>
        </div>
        <div class="drive-profile-actions">
          <button type="button" class="btn btn-primary btn-xs restore-drive-profile-btn" data-id="${escapeHtml(prof.id)}">
            ${existsLocal ? '🔄 Atualizar do Drive' : '📥 Resgatar p/ o App'}
          </button>
          <button type="button" class="btn btn-danger-outline btn-xs delete-drive-profile-btn" data-id="${escapeHtml(prof.id)}" data-name="${escapeHtml(prof.name)}">
            🗑️ Excluir do Drive
          </button>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.restore-drive-profile-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.id;
      const url = getDriveModalUrl();
      try {
        const res = await runWithStatusTicker(btn, 'Resgatando...', () => loadDriveProfile(url, targetId), { showModelName: false });
        if (!res.found || !res.profile) {
          showToast('Perfil não encontrado no Google Drive.', 'err');
          return;
        }
        state = upsertImportedProfile(state, res.profile, { driveWebhookUrl: url });
        currentEditingEpisodeId = null;
        await persist();
        refreshAllUI();
        const firstEp = getCreatorEpisodes()[0];
        if (firstEp) loadEpisodeIntoFactory(firstEp);
        else clearFactoryFields();
        renderDriveProfilesList();
        const cur = getActiveCreator();
        const docsCount = cur?.referenceDocs?.length || 0;
        const hasBriefing = Boolean((cur?.brandBriefing || '').trim());
        const detail = [docsCount ? `${docsCount} doc(s)` : '', hasBriefing ? 'Diretriz ativa' : ''].filter(Boolean).join(' • ');
        showToast(`Perfil "${res.profile.creator?.name}" resgatado do Drive!${detail ? ` (${detail})` : ''}`, 'ok');
      } catch (err) {
        showToast(err.message, 'err');
      }
    });
  });

  listEl.querySelectorAll('.delete-drive-profile-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.id;
      const targetName = btn.dataset.name || 'Perfil';
      const url = getDriveModalUrl();
      if (!confirm(`Excluir permanentemente o perfil "${targetName}" do Google Drive (backup e pasta na nuvem)?`)) {
        return;
      }
      try {
        await runWithStatusTicker(
          btn,
          'Excluindo...',
          () => deleteDriveProfile(url, { creatorId: targetId, creatorName: targetName, deleteReadableFolder: true }),
          { showModelName: false }
        );
        driveProfilesCache = driveProfilesCache.filter((p) => p.id !== targetId);

        const existsLocal = state.creators.some((c) => c.id === targetId);
        if (existsLocal && state.creators.length > 1) {
          if (confirm(`O perfil "${targetName}" também está salvo neste aparelho. Deseja removê-lo do App também?`)) {
            state = removeCreatorFromState(state, targetId);
            currentEditingEpisodeId = null;
            await persist();
            refreshAllUI();
            const nextEp = getCreatorEpisodes()[0];
            if (nextEp) loadEpisodeIntoFactory(nextEp);
            else clearFactoryFields();
          }
        }
        renderDriveProfilesList();
        showToast(`Perfil "${targetName}" excluído do Google Drive!`, 'ok');
      } catch (err) {
        showToast(err.message, 'err');
      }
    });
  });
}

// ============================================================================
// TAB 1: DNA DO CRIADOR (MULTI-PERFIS)
// ============================================================================

function renderCreatorSelect() {
  const sel = document.getElementById('activeCreatorSelect');
  sel.innerHTML = state.creators
    .map((c) => `<option value="${c.id}" ${c.id === state.activeCreatorId ? 'selected' : ''}>${escapeHtml(c.name)} (${escapeHtml(c.handle || 'sem @')})</option>`)
    .join('');
}

function loadCreatorIntoForm() {
  const c = getActiveCreator();
  if (!c) return;
  document.getElementById('c_name').value = c.name || '';
  document.getElementById('c_handle').value = c.handle || '';
  document.getElementById('c_niche').value = c.niche || '';
  document.getElementById('c_positioning').value = c.positioning || '';
  document.getElementById('c_brandColor').value = c.brandColor || '#EC4899';
  document.getElementById('c_visualStyle').value = c.visualStyle || '';
  document.getElementById('c_targetGroupPrefix').value = c.targetGroupPrefix || 'A pessoa que';
  document.getElementById('c_audience').value = c.audience || '';
  document.getElementById('c_pains').value = c.pains || '';
  document.getElementById('c_desires').value = c.desires || '';
  document.getElementById('c_pronoun').value = c.pronoun || 'você';
  document.getElementById('c_tone').value = c.tone || '';
  document.getElementById('c_forbiddenWords').value = c.forbiddenWords || '';
  document.getElementById('c_product').value = c.product || '';
  document.getElementById('c_objections').value = c.objections || '';
  document.getElementById('c_manychatKeyword').value = c.manychatKeyword || '';
  const briefingEl = document.getElementById('c_brandBriefing');
  if (briefingEl) briefingEl.value = c.brandBriefing || '';
  renderCreatorDocsList();
}

function wireCreatorTab() {
  document.getElementById('activeCreatorSelect').addEventListener('change', async (e) => {
    state.activeCreatorId = e.target.value;
    await persist();
    currentEditingEpisodeId = null;
    refreshAllUI();
    const firstEp = getCreatorEpisodes()[0];
    if (firstEp) loadEpisodeIntoFactory(firstEp);
    else clearFactoryFields();
    showToast(`Perfil ativo: ${getActiveCreator().name}`, 'ok');
  });

  document.getElementById('openDriveProfilesBtn').addEventListener('click', () => {
    openDriveModalForActiveCreator();
  });

  document.getElementById('saveCreatorBtn').addEventListener('click', async () => {
    const active = syncFormToActiveCreator();
    await persist();
    renderCreatorSelect();
    renderFactoryContextBar();
    renderQuickFillFactory();
    await updateCoverPreview();

    const webhook = getEffectiveDriveWebhook(state, active);
    if (webhook) {
      try {
        const payloadState = buildFilteredDriveState(state, active?.id, active?.driveOnlyActive !== false);
        const res = await syncToGoogleDrive(payloadState, webhook, { mergeProfiles: true });
        if (active) {
          active.driveLastSync = res.syncedAt || new Date().toISOString();
          active.driveFolderUrl = res.folderUrl || active.driveFolderUrl || '';
          await persist();
          updateStatusIndicators();
        }
        const msg = formatDriveSyncFeedback(res, active, `DNA de "${active.name}" salvo no App e sincronizado no Google Drive!`);
        showToast(msg.text, msg.type);
        return;
      } catch (err) {
        showToast(`DNA salvo no aparelho, mas falhou ao enviar ao Drive: ${err.message}`, 'err');
        return;
      }
    }
    showToast('DNA do Criador salvo na memória!', 'ok');
  });

  document.getElementById('quickFillActiveCreatorBtn').addEventListener('click', async () => {
    await handleQuickFillActiveCreator();
  });

  document.getElementById('newCreatorBtn').addEventListener('click', async () => {
    const newId = uid('creator');
    state.creators.push({
      id: newId,
      name: `Novo Criador ${state.creators.length + 1}`,
      handle: '@novoperfil',
      niche: '',
      positioning: '',
      targetGroupPrefix: 'A pessoa que',
      audience: '',
      pains: '',
      desires: '',
      objections: '',
      pronoun: 'você',
      tone: 'Conversa natural e direta, sem parecer seminário.',
      forbiddenWords: 'oi gente tudo bem, outrossim',
      product: '',
      manychatKeyword: 'QUERO',
      brandColor: '#8B5CF6',
      visualStyle: 'Minimalista editorial estilo Apple, luz natural limpa',
      referenceDocs: [],
      brandBriefing: '',
      driveWebhookUrl: '',
      driveOnlyActive: true,
      driveLastSync: null,
      driveFolderUrl: ''
    });
    state.activeCreatorId = newId;
    await persist();
    refreshAllUI();
    clearFactoryFields();
    showToast('Novo perfil criado! Use o Preenchimento Rápido ou preencha abaixo.', 'ok');
  });

  document.getElementById('deleteCreatorBtn').addEventListener('click', async () => {
    if (state.creators.length <= 1) {
      showToast('Você precisa manter pelo menos 1 perfil de criador.', 'err');
      return;
    }
    const active = getActiveCreator();
    if (!confirm(`Excluir o perfil "${active.name}" e suas séries/roteiros?`)) return;

    const webhook = getEffectiveDriveWebhook(state, active);
    let removedFromDrive = false;
    if (webhook && confirm(`Deseja também excluir "${active.name}" do Google Drive (backup e pasta na nuvem)?\n\nOK = Excluir do App e do Google Drive\nCancelar = Excluir apenas deste aparelho`)) {
      try {
        await deleteDriveProfile(webhook, {
          creatorId: active.id,
          creatorName: active.name,
          deleteReadableFolder: true
        });
        removedFromDrive = true;
      } catch (err) {
        showToast(`Removido localmente, mas falhou no Drive: ${err.message}`, 'err');
      }
    }

    state = removeCreatorFromState(state, active.id);
    currentEditingEpisodeId = null;
    await persist();
    refreshAllUI();
    const nextEp = getCreatorEpisodes()[0];
    if (nextEp) loadEpisodeIntoFactory(nextEp);
    else clearFactoryFields();
    showToast(removedFromDrive ? 'Perfil removido do App e do Google Drive!' : 'Perfil removido deste aparelho.', 'ok');
  });

  document.getElementById('applyProfessionBtn').addEventListener('click', async () => {
    const profId = document.getElementById('importProfessionSelect').value;
    await importProfessionForActiveCreator(profId);
  });

  // Upload de Documentos de Marca (PDF, TXT, MD) + Síntese Primal Branding
  // Nota: #c_docUploadBtn é um <label for="c_docUploadInput"> nativo para funcionar sem bloqueio no PC e Mobile
  const docUploadInput = document.getElementById('c_docUploadInput');
  document.getElementById('c_docUploadBtn')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      docUploadInput?.click();
    }
  });

  docUploadInput?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const uploadBtn = document.getElementById('c_docUploadBtn');
    const creator = syncFormToActiveCreator();
    creator.referenceDocs = Array.isArray(creator.referenceDocs) ? creator.referenceDocs : [];

    try {
      await runWithStatusTicker(uploadBtn, 'Lendo arquivo...', async (onStatus) => {
        for (const file of files) {
          const docData = await extractTextFromUploadedFile(file, {
            apiKey: state.settings.geminiKey,
            modelName: state.settings.geminiModel,
            autoRoute: state.settings.autoRouteModel !== false,
            onStatus
          });
          const entry = {
            id: uid('doc'),
            ...docData,
            addedAt: new Date().toISOString()
          };
          const existingIdx = creator.referenceDocs.findIndex((d) => d.name === docData.name);
          if (existingIdx >= 0) creator.referenceDocs[existingIdx] = entry;
          else creator.referenceDocs.push(entry);
        }

        if (!creator.brandBriefing && state.settings.geminiKey) {
          onStatus?.('Sintetizando diretriz da marca...');
          const syn = await synthesizeBrandBriefing({
            creator,
            docs: creator.referenceDocs,
            apiKey: state.settings.geminiKey,
            modelName: state.settings.geminiModel,
            autoRoute: state.settings.autoRouteModel !== false,
            onStatus
          });
          creator.brandBriefing = syn.briefing || '';
          const briefingEl = document.getElementById('c_brandBriefing');
          if (briefingEl) briefingEl.value = creator.brandBriefing;
        }
      });

      await persist();
      renderCreatorDocsList();

      const webhook = getEffectiveDriveWebhook(state, creator);
      if (webhook) {
        try {
          const payloadState = buildFilteredDriveState(state, creator.id, creator.driveOnlyActive !== false);
          const driveRes = await syncToGoogleDrive(payloadState, webhook, { mergeProfiles: true });
          creator.driveLastSync = driveRes.syncedAt || new Date().toISOString();
          creator.driveFolderUrl = driveRes.folderUrl || creator.driveFolderUrl || '';
          await persist();
          updateStatusIndicators();
          const msg = formatDriveSyncFeedback(driveRes, creator, `${files.length} documento(s) anexado(s) e sincronizado(s) com o Drive!`);
          showToast(msg.text, msg.type);
        } catch (driveErr) {
          showToast(`${files.length} documento(s) anexado(s) no aparelho, mas falhou ao enviar ao Drive: ${driveErr.message}`, 'err');
        }
      } else {
        showToast(`${files.length} documento(s) anexado(s) ao perfil "${creator.name}"! Salve no Drive se quiser usar em outro aparelho.`, 'ok');
      }
    } catch (err) {
      showToast(err.message, 'err');
    } finally {
      docUploadInput.value = '';
    }
  });

  document.getElementById('c_synthesizeDocsBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('c_synthesizeDocsBtn');
    const creator = syncFormToActiveCreator();
    try {
      const syn = await runWithStatusTicker(btn, 'Sintetizando diretriz...', (onStatus) =>
        synthesizeBrandBriefing({
          creator,
          docs: creator.referenceDocs || [],
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );
      creator.brandBriefing = syn.briefing || '';
      const briefingEl = document.getElementById('c_brandBriefing');
      if (briefingEl) briefingEl.value = creator.brandBriefing;
      await persist();
      showToast(`Diretriz estratégica atualizada (${syn.generatedBy})!`, 'ok');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });
}

function formatDriveSyncFeedback(res, activeCreator, fallbackOkMsg) {
  const hasBrandAssets = Boolean((activeCreator?.brandBriefing || '').trim()) || (activeCreator?.referenceDocs?.length || 0) > 0;
  if (hasBrandAssets && res?.version !== 'v14') {
    return {
      type: 'err',
      text: 'Dados salvos no JSON do Drive, mas seu Google Apps Script ainda está na versão antiga. Atualize para v14 e publique "Nova versão" para criar a pasta _documentos/!'
    };
  }
  if (res?.version === 'v14' && Number(res?.exportedDocs || 0) > 0) {
    return {
      type: 'ok',
      text: `Salvo no Google Drive! (${res.exportedDocs} arquivo(s) gravado(s) na pasta _documentos/ do perfil)`
    };
  }
  return { type: 'ok', text: fallbackOkMsg };
}

function renderCreatorDocsList() {
  const listEl = document.getElementById('c_docsList');
  if (!listEl) return;
  const creator = getActiveCreator();
  const docs = Array.isArray(creator?.referenceDocs) ? creator.referenceDocs : [];

  if (!docs.length) {
    listEl.innerHTML = '<div class="muted-xs">Nenhum arquivo anexado ainda (suporta .pdf, .txt e .md).</div>';
    return;
  }

  listEl.innerHTML = docs.map((d) => {
    const kb = Math.max(1, Math.round((Number(d.size) || 0) / 1024));
    const chars = Number(d.charCount || d.extractedText?.length || 0).toLocaleString('pt-BR');
    return `
      <div class="doc-item-card">
        <div class="doc-item-meta">
          <strong>📄 ${escapeHtml(d.name || 'Documento')}</strong>
          <span class="muted-xs">${kb} KB • ${chars} caracteres extraídos</span>
          <details class="mt-4">
            <summary class="muted-xs" style="cursor:pointer;">👁️ Ver trecho extraído</summary>
            <pre class="ep-preview-script mt-6">${escapeHtml((d.extractedText || '').slice(0, 1500))}${(d.extractedText || '').length > 1500 ? '\n...' : ''}</pre>
          </details>
        </div>
        <button type="button" class="btn btn-danger-outline btn-xs del-creator-doc-btn" data-doc-id="${escapeHtml(d.id)}" title="Remover documento">🗑️</button>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.del-creator-doc-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const c = getActiveCreator();
      if (!c) return;
      c.referenceDocs = (c.referenceDocs || []).filter((doc) => doc.id !== btn.dataset.docId);
      await persist();
      renderCreatorDocsList();
      showToast('Documento removido deste perfil.', 'ok');
    });
  });
}

function syncFormToActiveCreator() {
  const c = getActiveCreator();
  if (!c) return c;
  c.name = document.getElementById('c_name').value.trim() || 'Criador Sem Nome';
  c.handle = document.getElementById('c_handle').value.trim();
  c.niche = document.getElementById('c_niche').value.trim();
  c.positioning = document.getElementById('c_positioning').value.trim();
  c.brandColor = document.getElementById('c_brandColor').value;
  c.visualStyle = document.getElementById('c_visualStyle').value.trim();
  c.targetGroupPrefix = document.getElementById('c_targetGroupPrefix').value;
  c.audience = document.getElementById('c_audience').value.trim();
  c.pains = document.getElementById('c_pains').value.trim();
  c.desires = document.getElementById('c_desires').value.trim();
  c.pronoun = document.getElementById('c_pronoun').value;
  c.tone = document.getElementById('c_tone').value.trim();
  c.forbiddenWords = document.getElementById('c_forbiddenWords').value.trim();
  c.product = document.getElementById('c_product').value.trim();
  c.objections = document.getElementById('c_objections').value.trim();
  c.manychatKeyword = document.getElementById('c_manychatKeyword').value.trim().toUpperCase();
  const briefingEl = document.getElementById('c_brandBriefing');
  if (briefingEl) c.brandBriefing = briefingEl.value.trim();
  return c;
}

async function handleQuickFillActiveCreator() {
  const creator = syncFormToActiveCreator();
  if (!creator) return;

  if (!creator.niche && !creator.positioning) {
    showToast('Digite pelo menos o Nicho ou Posicionamento do Criador Ativo no formulário (ou escolha uma das 33 Profissões).', 'err');
    switchTab('tab-creator');
    document.getElementById('c_niche').focus();
    return;
  }

  const btns = [
    document.getElementById('quickFillActiveCreatorBtn'),
    document.getElementById('factoryQuickFillDnaBtn')
  ].filter(Boolean);

  try {
    const filled = await runWithStatusTicker(btns, 'Gerando DNA do Criador...', (onStatus) =>
      generateCreatorDnaQuickFill({
        creator,
        apiKey: state.settings.geminiKey,
        modelName: state.settings.geminiModel,
        autoRoute: state.settings.autoRouteModel !== false,
        onStatus
      })
    );

    creator.niche = filled.niche || creator.niche;
    creator.positioning = filled.positioning || creator.positioning;
    creator.targetGroupPrefix = filled.targetGroupPrefix || creator.targetGroupPrefix || 'A pessoa que';
    creator.audience = filled.audience || creator.audience;
    creator.pains = filled.pains || creator.pains;
    creator.desires = filled.desires || creator.desires;
    creator.objections = filled.objections || creator.objections;
    creator.pronoun = filled.pronoun || creator.pronoun || 'você';
    creator.tone = filled.tone || creator.tone;
    creator.forbiddenWords = filled.forbiddenWords || creator.forbiddenWords;
    creator.product = filled.product || creator.product;
    creator.manychatKeyword = (filled.manychatKeyword || creator.manychatKeyword || 'EUQUERO').toUpperCase();
    creator.visualStyle = filled.visualStyle || creator.visualStyle;

    let addedSeries = 0;
    (filled.seriesSuggestions || []).forEach((s) => {
      const exists = state.series.some((ex) => ex.creatorId === creator.id && ex.name === s.title);
      if (!exists && s.title) {
        const sId = uid('serie');
        state.series.push({
          id: sId,
          creatorId: creator.id,
          name: s.title,
          modelId: s.modelId || 'serie_01',
          description: `Série personalizada para ${creator.name}`,
          color: creator.brandColor || '#8B5CF6',
          createdAt: new Date().toISOString()
        });
        (s.parts || []).forEach((partTitle, idx) => {
          state.episodes.push({
            id: uid('ep'),
            creatorId: creator.id,
            seriesId: sId,
            partNumber: idx + 1,
            title: partTitle,
            onScreenText: `${s.title} • Parte ${idx + 1}`,
            headlines: [String(partTitle).slice(0, 48)],
            funnelStage: idx === 2 ? 'meio' : 'topo',
            viralGoal: 'share',
            status: 'ideia',
            script: '',
            caption: '',
            editingPrompt: '',
            coverImagePrompt: '',
            coverDataUrl: '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
        });
        addedSeries++;
      }
    });

    await persist();
    refreshAllUI();
    const note = filled.fallbackReason ? ' (Gemini congestionado no Google — contingência aplicada)' : '';
    showToast(`DNA de "${creator.name}" completado (${filled.generatedBy}) + ${addedSeries} séries!${note}`, 'ok');
  } catch (err) {
    showToast(`Erro no preenchimento rápido: ${err.message}`, 'err');
  }
}

async function importProfessionForActiveCreator(profId) {
  const prof = PROFESSIONS.find((p) => p.id === profId);
  if (!prof) return;
  const creator = syncFormToActiveCreator();

  creator.professionId = prof.id;
  creator.niche = `${prof.name} (${prof.category})`;
  creator.positioning = prof.subtitle;

  // Populate full DNA fields from the selected profession's scenarios & desires
  const s3Parts = prof.series.find((s) => s.modelId === 'serie_03')?.parts || [];
  const s5Parts = prof.series.find((s) => s.modelId === 'serie_05')?.parts || [];
  const firstS3 = s3Parts[0] || '';
  const detectedPrefix = ['A mulher que', 'A mãe que', 'O homem que', 'A empreendedora que', 'O profissional que']
    .find((pref) => firstS3.startsWith(pref)) || 'A pessoa que';

  creator.targetGroupPrefix = detectedPrefix;
  creator.audience = `Público interessado em ${prof.name} que se identifica com: "${prof.subtitle}"`;
  creator.pains = (s3Parts.length ? s3Parts : prof.series.slice(0, 3).map((s) => s.parts[0]))
    .slice(0, 3)
    .map((txt, i) => `${i + 1}. ${txt}`)
    .join('\n');
  creator.desires = (s5Parts.length ? s5Parts : prof.series.slice(2, 5).map((s) => s.parts[0]))
    .slice(0, 3)
    .map((txt, i) => `${i + 1}. ${txt}`)
    .join('\n');
  creator.objections = `"Não tenho tempo para aplicar isso agora", "Acho difícil manter consistência", "Já tentei outras dicas de ${prof.name} antes".`;
  creator.pronoun = 'você';
  creator.tone = `Direto, acolhedor e prático — conversa leve como com uma amiga sobre ${prof.name}.`;
  creator.forbiddenWords = 'oi gente tudo bem, olá pessoal, outrossim, hodiernamente, jargões técnicos complicados';
  creator.product = `Consultoria / Atendimento Especializado em ${prof.name}`;
  creator.manychatKeyword = prof.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase()
    .slice(0, 8) || 'GUIA';
  creator.visualStyle = 'Minimalista editorial estilo Apple, luz natural limpa e contraste nítido';

  let importedSeriesCount = 0;
  prof.series.forEach((s) => {
    const exists = state.series.some((ex) => ex.creatorId === creator.id && ex.name === s.title);
    if (!exists) {
      const sId = uid('serie');
      state.series.push({
        id: sId,
        creatorId: creator.id,
        name: s.title,
        modelId: s.modelId,
        description: `Série oficial de ${prof.name} (Guia 33 Profissões)`,
        color: creator.brandColor || '#8B5CF6',
        createdAt: new Date().toISOString()
      });
      // Import Parts 1, 2, 3 as ready-to-generate Idea cards
      s.parts.forEach((partTitle, idx) => {
        state.episodes.push({
          id: uid('ep'),
          creatorId: creator.id,
          seriesId: sId,
          partNumber: idx + 1,
          title: partTitle,
          onScreenText: `${s.title} • Parte ${idx + 1}`,
          headlines: [partTitle.slice(0, 48)],
          funnelStage: 'topo',
          viralGoal: 'share',
          status: 'ideia',
          script: '',
          caption: '',
          editingPrompt: '',
          coverImagePrompt: '',
          coverDataUrl: '',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
      });
      importedSeriesCount++;
    }
  });

  await persist();
  refreshAllUI();
  showToast(`DNA preenchido com "${prof.name}" + ${importedSeriesCount} séries oficiais importadas!`, 'ok');
}

// ============================================================================
// TAB 2: RADAR DE TEMAS QUENTES (PORTAL GOOGLE NEWS + TIMING)
// ============================================================================

function getPortalCacheKey(catId, subCatId, dateFilter, focusQuery = '') {
  const normSub = catId === 'entretenimento' ? (subCatId || 'todas') : 'all';
  const normQ = catId === 'busca' ? String(focusQuery || '').trim().toLowerCase() : '';
  return `${catId || 'brasil'}::${normSub}::${dateFilter || 'any'}::${normQ}`;
}

function getCurrentPortalArticlesList() {
  const cId = getActiveCreator()?.id;
  const cached = state.hotTopicsCache?.[cId];
  const focusQ = activePortalSearchQuery || cached?.focusQuery || document.getElementById('radarPortalSearchInput')?.value.trim() || document.getElementById('radarQueryInput')?.value.trim() || '';
  const key = getPortalCacheKey(activePortalCategory, activePortalSubCategory, activePortalDateFilter, focusQ);
  if (portalCategoryCache.has(key)) {
    return portalCategoryCache.get(key) || [];
  }
  if (cached && cached.activeCategory === activePortalCategory && (cached.dateFilter || 'any') === activePortalDateFilter) {
    return cached.portalArticles || [];
  }
  return [];
}

function updatePortalSelectionUI() {
  const count = selectedPortalArticlesMap.size;
  const countEl = document.getElementById('radarSelectionCount');
  const clearBtn = document.getElementById('clearSelectedNewsBtn');
  const genBtn = document.getElementById('generateSelectedNewsBtn');
  if (countEl) {
    countEl.textContent = count > 0
      ? `${count} notícia(s) selecionada(s) (entre categorias) para gerar pautas`
      : 'Selecione notícias abaixo (pode misturar categorias) para gerar pautas de aprovação';
  }
  if (clearBtn) clearBtn.classList.toggle('hidden', count === 0);
  if (genBtn) genBtn.disabled = count === 0;
}

async function loadAllPortalCategories() {
  const listEl = document.getElementById('radarPortalList');
  const refreshBtn = document.getElementById('refreshPortalBtn');

  if (listEl) {
    listEl.innerHTML = `<div class="sub-card"><span class="ai-loading-inline"><span class="ai-spinner" aria-hidden="true"></span><span>Atualizando todas as 7 categorias do Google Notícias...</span></span></div>`;
  }

  try {
    const activeCreator = getActiveCreator();
    const allPortal = await runWithStatusTicker(refreshBtn, 'Atualizando tudo...', () =>
      fetchGoogleNewsAllCategories({
        dateFilter: activePortalDateFilter,
        driveWebhookUrl: getEffectiveDriveWebhook(state, activeCreator),
        creator: activeCreator
      }),
      { showModelName: false }
    );

    if (allPortal.byCategory && typeof allPortal.byCategory === 'object') {
      Object.entries(allPortal.byCategory).forEach(([catId, items]) => {
        const key = getPortalCacheKey(catId, 'todas', activePortalDateFilter, '');
        portalCategoryCache.set(key, items || []);
      });
    }

    if (activePortalCategory === 'busca') {
      activePortalCategory = allPortal.byCategory?.bolha?.length
        ? 'bolha'
        : inferCreatorDefaultCategory(activeCreator);
    }
    renderRadarPortal();
    const bolhaMsg = allPortal.byCategory?.bolha?.length ? ' + 🎯 Sua Bolha' : '';
    showToast(`Todas as ${GOOGLE_NEWS_CATEGORIES.length} categorias${bolhaMsg} atualizadas (${allPortal.allItems.length} notícias)!`, 'ok');
  } catch (err) {
    if (listEl) {
      listEl.innerHTML = `<div class="sub-card"><p class="muted-sm" style="color:var(--red);">Não foi possível atualizar os portais agora: ${escapeHtml(err.message)}</p></div>`;
    }
  }
}

async function loadPortalCategoryArticles() {
  const listEl = document.getElementById('radarPortalList');
  const refreshBtn = document.getElementById('refreshPortalBtn');
  const cId = getActiveCreator()?.id;
  const cached = state.hotTopicsCache?.[cId];
  const focusQ = activePortalCategory === 'busca'
    ? (activePortalSearchQuery || document.getElementById('radarPortalSearchInput')?.value.trim() || cached?.focusQuery || document.getElementById('radarQueryInput').value.trim())
    : '';

  if (listEl) {
    listEl.innerHTML = `<div class="sub-card"><span class="ai-loading-inline"><span class="ai-spinner" aria-hidden="true"></span><span>Carregando notícias reais do Google Notícias...</span></span></div>`;
  }

  try {
    const portal = await runWithStatusTicker(refreshBtn, 'Atualizando...', () =>
      fetchGoogleNewsPortal({
        categoryId: activePortalCategory === 'busca' ? 'brasil' : activePortalCategory,
        subCategoryId: activePortalSubCategory,
        focusQuery: focusQ,
        dateFilter: activePortalDateFilter,
        driveWebhookUrl: getEffectiveDriveWebhook(state, getActiveCreator())
      }),
      { showModelName: false }
    );
    const key = getPortalCacheKey(activePortalCategory, activePortalSubCategory, activePortalDateFilter, focusQ);
    portalCategoryCache.set(key, portal.items || []);
    renderRadarPortal();
  } catch (err) {
    if (listEl) {
      listEl.innerHTML = `<div class="sub-card"><p class="muted-sm" style="color:var(--red);">Não foi possível atualizar esta editoria agora: ${escapeHtml(err.message)}</p></div>`;
    }
  }
}

function wireRadarTab() {
  const topDateSel = document.getElementById('radarDateFilter');
  const portalDateSel = document.getElementById('radarPortalDateFilter');

  topDateSel.addEventListener('change', () => {
    activePortalDateFilter = topDateSel.value || 'any';
    portalDateSel.value = activePortalDateFilter;
  });

  portalDateSel.addEventListener('change', () => {
    activePortalDateFilter = portalDateSel.value || 'any';
    topDateSel.value = activePortalDateFilter;
    loadAllPortalCategories();
  });

  document.getElementById('refreshPortalBtn').addEventListener('click', () => {
    loadAllPortalCategories();
  });

  const portalSearchInput = document.getElementById('radarPortalSearchInput');
  const clearPortalSearchBtn = document.getElementById('clearPortalSearchBtn');

  const triggerPortalSearch = () => {
    const q = (portalSearchInput?.value || '').trim();
    if (!q) {
      activePortalSearchQuery = '';
      if (clearPortalSearchBtn) clearPortalSearchBtn.classList.add('hidden');
      activePortalCategory = inferCreatorDefaultCategory(getActiveCreator());
      const defaultKey = getPortalCacheKey(activePortalCategory, activePortalSubCategory, activePortalDateFilter, '');
      if (portalCategoryCache.has(defaultKey)) {
        renderRadarPortal();
      } else {
        loadPortalCategoryArticles();
      }
      return;
    }
    activePortalSearchQuery = q;
    activePortalCategory = 'busca';
    if (clearPortalSearchBtn) clearPortalSearchBtn.classList.remove('hidden');
    loadPortalCategoryArticles();
  };

  document.getElementById('radarPortalSearchBtn').addEventListener('click', triggerPortalSearch);
  portalSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      triggerPortalSearch();
    }
  });
  portalSearchInput.addEventListener('input', () => {
    if (!portalSearchInput.value.trim() && activePortalSearchQuery) {
      triggerPortalSearch();
    }
  });
  clearPortalSearchBtn.addEventListener('click', () => {
    portalSearchInput.value = '';
    activePortalSearchQuery = '';
    clearPortalSearchBtn.classList.add('hidden');
    activePortalCategory = inferCreatorDefaultCategory(getActiveCreator());
    const defaultKey = getPortalCacheKey(activePortalCategory, activePortalSubCategory, activePortalDateFilter, '');
    if (portalCategoryCache.has(defaultKey)) {
      renderRadarPortal();
    } else {
      loadPortalCategoryArticles();
    }
  });

  document.getElementById('clearSelectedNewsBtn').addEventListener('click', () => {
    selectedPortalArticlesMap.clear();
    renderRadarPortal();
  });

  document.getElementById('generateSelectedNewsBtn').addEventListener('click', async () => {
    const btn = document.getElementById('generateSelectedNewsBtn');
    const chosen = Array.from(selectedPortalArticlesMap.values());
    if (!chosen.length) {
      showToast('Selecione pelo menos uma notícia no portal abaixo.', 'err');
      return;
    }

    try {
      const activeCreator = getActiveCreator();
      const cId = activeCreator.id;
      const existingCache = state.hotTopicsCache[cId] || { topics: [], sources: [], portalArticles: getCurrentPortalArticlesList() };
      const res = await runWithStatusTicker(btn, 'Gerando pautas das selecionadas...', (onStatus) =>
        generateAnglesFromSelectedNews({
          creator: activeCreator,
          articles: chosen,
          focusQuery: activePortalCategory === 'busca' ? (existingCache.focusQuery || '') : '',
          count: chosen.length,
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );

      const newSources = res.topics
        .filter((t) => t.sourceUrl)
        .map((t) => ({ title: `${t.trendTitle} (${t.sourceName})`, uri: t.sourceUrl }));
      const mergedSources = [...newSources, ...(existingCache.sources || [])].filter(
        (s, idx, arr) => s.uri && arr.findIndex((x) => x.uri === s.uri) === idx
      );
      const mergedUsed = [...new Set([...(res.usedArticleLinks || []), ...(existingCache.usedArticleLinks || [])])];

      state.hotTopicsCache[cId] = {
        ...existingCache,
        topics: [...res.topics, ...(existingCache.topics || [])],
        sources: mergedSources,
        usedArticleLinks: mergedUsed,
        generatedBy: `Google Notícias (Selecionadas) + ${formatModelDisplayName(res.modelUsed)}`
      };

      selectedPortalArticlesMap.clear();
      await persist();
      renderCachedHotTopics();
      document.getElementById('radarResults').scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast(`${res.topics.length} pauta(s) gerada(s) a partir das notícias selecionadas!`, 'ok');
    } catch (err) {
      showToast(`Erro ao gerar das selecionadas: ${err.message}`, 'err');
    }
  });

  document.getElementById('searchTrendsBtn').addEventListener('click', async () => {
    const btn = document.getElementById('searchTrendsBtn');
    const query = document.getElementById('radarQueryInput').value.trim();
    const dateFilter = document.getElementById('radarDateFilter').value || 'any';
    activePortalDateFilter = dateFilter;
    document.getElementById('radarPortalDateFilter').value = dateFilter;

    try {
      const activeCreator = getActiveCreator();
      const result = await runWithStatusTicker(btn, 'Buscando no Google Notícias...', (onStatus) =>
        searchHotTopics({
          creator: activeCreator,
          focusQuery: query,
          categoryId: query ? 'busca' : '',
          subCategoryId: activePortalSubCategory,
          dateFilter,
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          driveWebhookUrl: getEffectiveDriveWebhook(state, activeCreator),
          onStatus
        })
      );

      const cId = activeCreator.id;
      activePortalSearchQuery = query;
      const portalSearchInput = document.getElementById('radarPortalSearchInput');
      const clearPortalSearchBtn = document.getElementById('clearPortalSearchBtn');
      if (portalSearchInput) portalSearchInput.value = query;
      if (clearPortalSearchBtn) clearPortalSearchBtn.classList.toggle('hidden', !query);

      activePortalCategory = result.activeCategory || (query ? 'busca' : inferCreatorDefaultCategory(activeCreator));
      activePortalSubCategory = result.activeSubCategory || 'todas';
      if (result.portalByCategory && typeof result.portalByCategory === 'object') {
        Object.entries(result.portalByCategory).forEach(([catId, items]) => {
          const catKey = getPortalCacheKey(catId, 'todas', dateFilter, '');
          portalCategoryCache.set(catKey, items || []);
        });
      }
      if (activePortalCategory === 'busca' || !result.portalByCategory) {
        const cacheKey = getPortalCacheKey(activePortalCategory, activePortalSubCategory, dateFilter, query);
        portalCategoryCache.set(cacheKey, result.portalArticles || []);
      }

      state.hotTopicsCache[cId] = result;
      await persist();
      renderCachedHotTopics();
      showToast('Radar atualizado com 5 pautas reais do Google Notícias!', 'ok');
    } catch (err) {
      const banner = document.getElementById('radarStatusBanner');
      if (banner) {
        banner.classList.remove('hidden');
        banner.innerHTML = `⚠️ <strong>Erro no Radar:</strong> ${escapeHtml(err.message)}`;
      }
      showToast(`Erro no Radar: ${err.message}`, 'err');
    }
  });

  document.getElementById('radarModeGoogleBtn').addEventListener('click', () => {
    setRadarPortalMode('google');
  });

  document.getElementById('radarModeXBtn').addEventListener('click', () => {
    setRadarPortalMode('x');
  });

  document.getElementById('refreshXTrendsBtn').addEventListener('click', () => {
    xSearchResults = null;
    loadBrazilXTrends();
  });

  const xInput = document.getElementById('radarXFilterInput');
  const xLiveLink = document.getElementById('radarXOpenLiveLink');
  const xClearBtn = document.getElementById('radarXClearSearchBtn');

  const triggerXTopicSearch = async () => {
    const q = xInput?.value.trim() || '';
    if (!q) {
      xSearchResults = null;
      if (xClearBtn) xClearBtn.classList.add('hidden');
      renderRadarXTrends();
      return;
    }
    const btn = document.getElementById('radarXSearchBtn');
    const listEl = document.getElementById('radarXTrendsList');
    if (listEl) {
      listEl.innerHTML = `<div class="sub-card"><span class="ai-loading-inline"><span class="ai-spinner" aria-hidden="true"></span><span>Pesquisando "${escapeHtml(q)}" no X Brasil...</span></span></div>`;
    }
    try {
      const res = await runWithStatusTicker(
        btn,
        'Pesquisando X...',
        () => searchXTopicTrends({
          query: q,
          driveWebhookUrl: getEffectiveDriveWebhook(state, getActiveCreator())
        }),
        { showModelName: false }
      );
      xSearchResults = res;
      if (xLiveLink && res.xLiveSearchUrl) {
        xLiveLink.href = res.xLiveSearchUrl;
        xLiveLink.classList.remove('hidden');
      }
      if (xClearBtn) xClearBtn.classList.remove('hidden');
      renderRadarXTrends();
    } catch (err) {
      showToast(err.message, 'err');
      renderRadarXTrends();
    }
  };

  document.getElementById('radarXSearchBtn')?.addEventListener('click', triggerXTopicSearch);
  xInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      triggerXTopicSearch();
    }
  });
  xInput?.addEventListener('input', () => {
    const val = xInput.value.trim();
    if (xLiveLink) {
      if (val) {
        xLiveLink.href = `https://x.com/search?q=${encodeURIComponent(val)}&f=live`;
        xLiveLink.classList.remove('hidden');
      } else {
        xLiveLink.classList.add('hidden');
      }
    }
    if (!val && xSearchResults) {
      xSearchResults = null;
      if (xClearBtn) xClearBtn.classList.add('hidden');
    }
    renderRadarXTrends();
  });

  xClearBtn?.addEventListener('click', () => {
    if (xInput) xInput.value = '';
    xSearchResults = null;
    if (xLiveLink) xLiveLink.classList.add('hidden');
    xClearBtn.classList.add('hidden');
    renderRadarXTrends();
  });

  document.getElementById('clearSelectedXTrendsBtn').addEventListener('click', () => {
    selectedXTrendIds.clear();
    renderRadarXTrends();
  });

  document.getElementById('generateSelectedXTrendsBtn').addEventListener('click', async () => {
    const btn = document.getElementById('generateSelectedXTrendsBtn');
    const combinedPool = [...(xSearchResults?.items || []), ...(xTrendsCache.items || [])];
    const seenX = new Set();
    const chosen = combinedPool.filter((it) => {
      if (!selectedXTrendIds.has(it.id) || seenX.has(it.id)) return false;
      seenX.add(it.id);
      return true;
    });
    if (!chosen.length) {
      showToast('Selecione pelo menos 1 assunto do X Trending Topics abaixo.', 'err');
      return;
    }

    try {
      const activeCreator = getActiveCreator();
      const cId = activeCreator.id;
      const existingCache = state.hotTopicsCache[cId] || { topics: [], sources: [] };
      const res = await runWithStatusTicker(btn, 'Gerando roteiros do X...', (onStatus) =>
        generateAnglesFromXTrends({
          creator: activeCreator,
          trends: chosen,
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );

      const newSources = res.topics
        .filter((t) => t.sourceUrl)
        .map((t) => ({ title: `${t.trendTitle} (${t.sourceName})`, uri: t.sourceUrl }));
      const mergedSources = [...newSources, ...(existingCache.sources || [])].filter(
        (s, idx, arr) => s.uri && arr.findIndex((x) => x.uri === s.uri) === idx
      );

      state.hotTopicsCache[cId] = {
        ...existingCache,
        topics: [...res.topics, ...(existingCache.topics || [])],
        sources: mergedSources,
        generatedBy: `𝕏 Trending Topics Brasil (3 dias) + ${formatModelDisplayName(res.modelUsed)}`
      };

      selectedXTrendIds.clear();
      await persist();
      renderCachedHotTopics();
      renderRadarXTrends();
      document.getElementById('radarResults').scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast(`${res.topics.length} roteiro(s) gerado(s) a partir do X Brasil!`, 'ok');
    } catch (err) {
      showToast(`Erro ao gerar do X: ${err.message}`, 'err');
    }
  });
}

function setRadarPortalMode(mode = 'google') {
  activeRadarPortalMode = mode === 'x' ? 'x' : 'google';
  const googleBtn = document.getElementById('radarModeGoogleBtn');
  const xBtn = document.getElementById('radarModeXBtn');
  const googleSection = document.getElementById('radarPortalSection');
  const xSection = document.getElementById('radarXSection');

  if (googleBtn) googleBtn.classList.toggle('active', activeRadarPortalMode === 'google');
  if (xBtn) xBtn.classList.toggle('active', activeRadarPortalMode === 'x');
  if (googleSection) googleSection.classList.toggle('hidden', activeRadarPortalMode !== 'google');
  if (xSection) xSection.classList.toggle('hidden', activeRadarPortalMode !== 'x');

  if (activeRadarPortalMode === 'x') {
    if (!xTrendsCache.items.length) {
      loadBrazilXTrends();
    } else {
      renderRadarXTrends();
    }
  }
}

function updateXSelectionUI() {
  const count = selectedXTrendIds.size;
  const countEl = document.getElementById('radarXSelectionCount');
  const clearBtn = document.getElementById('clearSelectedXTrendsBtn');
  const genBtn = document.getElementById('generateSelectedXTrendsBtn');
  if (countEl) {
    countEl.textContent = count > 0
      ? `${count} assunto(s) do X selecionado(s) para gerar conteúdo`
      : 'Selecione assuntos do X abaixo para gerar roteiros';
  }
  if (clearBtn) clearBtn.classList.toggle('hidden', count === 0);
  if (genBtn) genBtn.disabled = count === 0;
}

async function loadBrazilXTrends() {
  const listEl = document.getElementById('radarXTrendsList');
  const btn = document.getElementById('refreshXTrendsBtn');
  if (listEl) {
    listEl.innerHTML = `<div class="sub-card"><span class="ai-loading-inline"><span class="ai-spinner" aria-hidden="true"></span><span>Buscando Trending Topics reais do X Brasil (últimos 3 dias)...</span></span></div>`;
  }

  try {
    const result = await runWithStatusTicker(
      btn,
      'Atualizando X...',
      () => fetchBrazilXTrends({
        driveWebhookUrl: getEffectiveDriveWebhook(state, getActiveCreator())
      }),
      { showModelName: false }
    );
    xTrendsCache = result;
    selectedXTrendIds.clear();
    renderRadarXTrends();
  } catch (err) {
    if (listEl) {
      listEl.innerHTML = `<div class="sub-card"><p class="muted-sm" style="color:var(--red);">${escapeHtml(err.message)}</p></div>`;
    }
    updateXSelectionUI();
  }
}

function renderRadarXTrends() {
  const dayTabsEl = document.getElementById('radarXDayTabs');
  const metaEl = document.getElementById('radarXMetaInfo');
  const listEl = document.getElementById('radarXTrendsList');
  const filterQ = (document.getElementById('radarXFilterInput')?.value || '').trim().toLowerCase();
  if (!dayTabsEl || !listEl) return;

  const isSearchMode = Boolean(xSearchResults && Array.isArray(xSearchResults.items) && xSearchResults.items.length);
  const allItems = isSearchMode
    ? xSearchResults.items
    : (Array.isArray(xTrendsCache.items) ? xTrendsCache.items : []);

  if (isSearchMode) {
    dayTabsEl.innerHTML = `
      <span class="badge-pill">🔍 Busca no X: "${escapeHtml(xSearchResults.query)}" (${allItems.length} itens)</span>
    `;
    if (metaEl) {
      metaEl.textContent = `📡 Resultados e repercussões para "${xSearchResults.query}" no X • Marque abaixo para gerar pautas ou clique em ✕ Limpar para voltar aos Trending Topics.`;
    }
  } else {
    dayTabsEl.innerHTML = X_TREND_DAY_FILTERS.map((df) => {
      const count = df.id === 'all' ? allItems.length : allItems.filter((it) => it.dayKey === df.id).length;
      return `
        <button type="button" class="portal-tab-btn x-day-tab-btn ${activeXDayFilter === df.id ? 'active' : ''}" data-day="${escapeHtml(df.id)}">
          ${escapeHtml(df.label)}${allItems.length ? ` (${count})` : ''}
        </button>
      `;
    }).join('');

    dayTabsEl.querySelectorAll('.x-day-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeXDayFilter = btn.dataset.day || 'all';
        renderRadarXTrends();
      });
    });

    if (metaEl) {
      metaEl.textContent = allItems.length
        ? `📡 Fonte: ${xTrendsCache.fetchedFrom || 'X Brasil'} • Atualizado em ${formatTrendDate(xTrendsCache.fetchedAt)}`
        : 'Clique em "🔄 Atualizar X Trends" ou digite qualquer assunto acima e clique em 🔍 Pesquisar no X.';
    }
  }

  const filtered = isSearchMode
    ? allItems
    : allItems.filter((it) => {
        if (activeXDayFilter !== 'all' && it.dayKey !== activeXDayFilter) return false;
        if (filterQ && !`${it.topic} ${it.sourceName}`.toLowerCase().includes(filterQ)) return false;
        return true;
      });

  if (!filtered.length) {
    listEl.innerHTML = `
      <div class="sub-card">
        <p class="muted-sm">${allItems.length ? 'Nenhum assunto do ranking local bate com esse texto. Clique em <strong>🔍 Pesquisar no X</strong> para buscar esse tema ao vivo!' : 'Nenhum Trending Topic carregado ainda. Clique em 🔄 Atualizar X Trends ou pesquise um assunto acima.'}</p>
      </div>`;
    updateXSelectionUI();
    return;
  }

  listEl.innerHTML = filtered.map((it) => {
    const isSelected = selectedXTrendIds.has(it.id);
    const openUrl = it.xSearchUrl || it.sourceUrl || '#';
    return `
      <div class="portal-news-card ${isSelected ? 'selected' : ''}" data-x-id="${escapeHtml(it.id)}">
        <div>
          <div class="portal-news-top">
            <label class="portal-check-wrap">
              <input type="checkbox" class="x-trend-check" data-x-id="${escapeHtml(it.id)}" ${isSelected ? 'checked' : ''} />
              <span>Selecionar</span>
            </label>
            <div class="inline-controls">
              <span class="x-trend-rank">#${Number(it.rank || 1)}</span>
              <span class="badge-pill">${escapeHtml(it.dayLabel || '3 dias')}</span>
            </div>
          </div>
          <div class="x-trend-topic mt-8">${escapeHtml(it.topic)}</div>
          ${it.volume ? `<div class="x-trend-volume mt-6">🔥 ${escapeHtml(it.volume)}</div>` : ''}
        </div>
        <div class="portal-news-footer">
          <span>𝕏 ${escapeHtml(it.sourceName || 'X Brasil')}</span>
          <a class="btn btn-secondary btn-xs" href="${escapeHtml(openUrl)}" target="_blank" rel="noopener noreferrer">↗ Ver no X</a>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.x-trend-check').forEach((chk) => {
    chk.addEventListener('change', () => {
      const id = chk.dataset.xId;
      if (chk.checked) selectedXTrendIds.add(id);
      else selectedXTrendIds.delete(id);
      chk.closest('.portal-news-card')?.classList.toggle('selected', chk.checked);
      updateXSelectionUI();
    });
  });

  updateXSelectionUI();
}

function renderRadarPortal() {
  const cId = getActiveCreator()?.id;
  const cached = state.hotTopicsCache?.[cId];
  const tabsEl = document.getElementById('radarCategoryTabs');
  const subBarEl = document.getElementById('radarSubCategoryBar');
  const listEl = document.getElementById('radarPortalList');
  const dateSel = document.getElementById('radarPortalDateFilter');
  if (!tabsEl || !subBarEl || !listEl) return;

  if (dateSel && dateSel.value !== activePortalDateFilter) {
    dateSel.value = activePortalDateFilter;
  }

  const portalSearchInput = document.getElementById('radarPortalSearchInput');
  const clearPortalSearchBtn = document.getElementById('clearPortalSearchBtn');
  const effectiveSearchQ = activePortalSearchQuery || cached?.focusQuery || '';
  if (portalSearchInput && portalSearchInput.value !== effectiveSearchQ && effectiveSearchQ) {
    portalSearchInput.value = effectiveSearchQ;
  }
  if (clearPortalSearchBtn) {
    clearPortalSearchBtn.classList.toggle('hidden', !(portalSearchInput?.value.trim() || effectiveSearchQ));
  }

  const tabs = [...GOOGLE_NEWS_CATEGORIES];
  const bolhaKey = getPortalCacheKey('bolha', 'todas', activePortalDateFilter, '');
  const bolhaItems = portalCategoryCache.get(bolhaKey) || [];
  if (bolhaItems.length) {
    tabs.unshift({ id: 'bolha', label: `🎯 Sua Bolha (${bolhaItems.length})` });
  }
  if (effectiveSearchQ) {
    tabs.unshift({ id: 'busca', label: `🔍 Busca: ${effectiveSearchQ}` });
  } else if (activePortalCategory === 'busca') {
    activePortalCategory = bolhaItems.length ? 'bolha' : inferCreatorDefaultCategory(getActiveCreator());
  }

  tabsEl.innerHTML = tabs.map((cat) => `
    <button type="button" class="portal-tab-btn ${activePortalCategory === cat.id ? 'active' : ''}" data-cat="${escapeHtml(cat.id)}">
      ${escapeHtml(cat.label)}
    </button>
  `).join('');

  tabsEl.querySelectorAll('.portal-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activePortalCategory = btn.dataset.cat;
      if (activePortalCategory !== 'entretenimento') {
        activePortalSubCategory = 'todas';
      }
      const focusQ = activePortalCategory === 'busca' ? effectiveSearchQ : '';
      const cacheKey = getPortalCacheKey(activePortalCategory, activePortalSubCategory, activePortalDateFilter, focusQ);
      if (portalCategoryCache.has(cacheKey)) {
        renderRadarPortal();
      } else {
        loadPortalCategoryArticles();
      }
    });
  });

  const entCat = GOOGLE_NEWS_CATEGORIES.find((c) => c.id === 'entretenimento');
  if (activePortalCategory === 'entretenimento' && entCat?.subcategories?.length) {
    subBarEl.classList.remove('hidden');
    subBarEl.innerHTML = entCat.subcategories.map((sub) => `
      <button type="button" class="portal-subtab-btn ${activePortalSubCategory === sub.id ? 'active' : ''}" data-sub="${escapeHtml(sub.id)}">
        ${escapeHtml(sub.label)}
      </button>
    `).join('');

    subBarEl.querySelectorAll('.portal-subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activePortalSubCategory = btn.dataset.sub;
        const cacheKey = getPortalCacheKey('entretenimento', activePortalSubCategory, activePortalDateFilter, '');
        if (portalCategoryCache.has(cacheKey)) {
          renderRadarPortal();
        } else {
          loadPortalCategoryArticles();
        }
      });
    });
  } else {
    subBarEl.classList.add('hidden');
    subBarEl.innerHTML = '';
  }

  const articles = getCurrentPortalArticlesList();
  const usedSet = new Set(cached?.usedArticleLinks || []);

  if (!articles.length) {
    listEl.innerHTML = `
      <div class="sub-card">
        <p class="muted-sm">Nenhuma notícia carregada nesta editoria/período ainda. Clique em <strong>🔄 Atualizar</strong> acima ou faça uma busca principal.</p>
      </div>`;
    updatePortalSelectionUI();
    return;
  }

  listEl.innerHTML = articles.map((art) => {
    const key = art.link || art.title;
    const isSelected = selectedPortalArticlesMap.has(key);
    const isAlreadyUsed = art.link && usedSet.has(art.link);
    const dateLabel = art.publishedAt || formatTrendDate(art.pubDate);

    return `
      <div class="portal-news-card ${isSelected ? 'selected' : ''}" data-key="${escapeHtml(key)}">
        <div>
          <div class="portal-news-top">
            <label class="portal-check-wrap">
              <input type="checkbox" class="portal-news-check" data-key="${escapeHtml(key)}" ${isSelected ? 'checked' : ''} />
              <span>Selecionar</span>
            </label>
            <div class="inline-controls">
              ${isAlreadyUsed ? `<span class="badge-pill">✓ Nos roteiros</span>` : ''}
              <span class="badge-pill">${escapeHtml(art.sourceName || 'Google Notícias')}</span>
            </div>
          </div>
          <div class="portal-news-title mt-8">${escapeHtml(art.title)}</div>
          ${art.summary ? `<p class="muted-xs mt-6">${escapeHtml(art.summary)}</p>` : ''}
        </div>
        <div class="portal-news-footer">
          <span>🕒 ${escapeHtml(dateLabel)}</span>
          ${art.link ? `<a class="btn btn-secondary btn-xs" href="${escapeHtml(art.link)}" target="_blank" rel="noopener noreferrer">↗ Abrir notícia</a>` : ''}
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('.portal-news-check').forEach((chk) => {
    chk.addEventListener('change', () => {
      const k = chk.dataset.key;
      const matched = articles.find((a) => (a.link || a.title) === k);
      if (chk.checked && matched) {
        selectedPortalArticlesMap.set(k, matched);
      } else {
        selectedPortalArticlesMap.delete(k);
      }
      chk.closest('.portal-news-card')?.classList.toggle('selected', chk.checked);
      updatePortalSelectionUI();
    });
  });

  updatePortalSelectionUI();
}

function renderCachedHotTopics() {
  const cId = getActiveCreator()?.id;
  const cached = state.hotTopicsCache?.[cId];
  const container = document.getElementById('radarResults');
  const banner = document.getElementById('radarStatusBanner');
  const sourcesBox = document.getElementById('radarSources');

  if (cached) {
    activePortalCategory = cached.activeCategory || inferCreatorDefaultCategory(getActiveCreator());
    activePortalSubCategory = cached.activeSubCategory || 'todas';
    activePortalDateFilter = cached.dateFilter || 'any';
    const topDateSel = document.getElementById('radarDateFilter');
    if (topDateSel) topDateSel.value = activePortalDateFilter;
    if (cached.portalByCategory && typeof cached.portalByCategory === 'object') {
      Object.entries(cached.portalByCategory).forEach(([catId, items]) => {
        const catKey = getPortalCacheKey(catId, 'todas', activePortalDateFilter, '');
        if (!portalCategoryCache.has(catKey)) {
          portalCategoryCache.set(catKey, items || []);
        }
      });
    }
    if (Array.isArray(cached.portalArticles)) {
      const key = getPortalCacheKey(activePortalCategory, activePortalSubCategory, activePortalDateFilter, cached.focusQuery || '');
      if (!portalCategoryCache.has(key)) {
        portalCategoryCache.set(key, cached.portalArticles);
      }
    }
  } else {
    activePortalCategory = inferCreatorDefaultCategory(getActiveCreator());
  }

  if (!cached || !cached.topics?.length) {
    banner.classList.add('hidden');
    sourcesBox.classList.add('hidden');
    container.innerHTML = `
      <div class="card">
        <h3>Pronto para caçar notícias reais 🔥</h3>
        <p class="muted-sm mt-6">Clique no botão acima para carregar as manchetes reais do Google Notícias, gerar 5 conteúdos conectados ao DNA de <strong>${escapeHtml(getActiveCreator()?.name)}</strong> e explorar todas as editorias abaixo.</p>
      </div>`;
    renderRadarPortal();
    return;
  }

  banner.classList.remove('hidden');
  banner.innerHTML = `📡 <strong>Fonte:</strong> ${escapeHtml(cached.generatedBy || 'Google Notícias')} — Clique em <em>"Criar na Fábrica"</em> em qualquer ângulo abaixo para gerar roteiro, capa e legenda prontos.`;

  container.innerHTML = cached.topics.map((topic, tIdx) => {
    const hasMeta = Boolean(topic.sourceName || topic.publishedAt || topic.sourceUrl);
    const metaHtml = hasMeta ? `
      <div class="trend-source-row">
        <span>📰 <strong>${escapeHtml(topic.sourceName || 'Google Notícias')}</strong>${topic.publishedAt ? ` • 🕒 ${escapeHtml(topic.publishedAt)}` : ''}</span>
        ${topic.sourceUrl ? `<a class="btn btn-secondary btn-xs" href="${escapeHtml(topic.sourceUrl)}" target="_blank" rel="noopener noreferrer">↗ Abrir notícia</a>` : ''}
      </div>` : '';
    return `
    <div class="card trend-card">
      <div>
        <div class="inline-controls">
          <span class="badge-pill">TIMING QUENTE #${tIdx + 1}</span>
          ${topic.categoryLabel ? `<span class="badge-pill">${escapeHtml(topic.categoryLabel)}</span>` : ''}
        </div>
        <h3 class="mt-8">${escapeHtml(topic.trendTitle)}</h3>
        <p class="muted-sm mt-6">${escapeHtml(topic.timingWhy)}</p>
        ${metaHtml}
        <div class="rule-hint mt-8">🎯 <strong>Ponte para sua bolha:</strong> ${escapeHtml(topic.bubbleBridge)}</div>
      </div>
      <div>
        ${(topic.angles || []).map((ang) => {
          const funnelTag = ang.funnel === 'fundo' ? 'tag-fundo' : ang.funnel === 'meio' ? 'tag-meio' : 'tag-topo';
          const funnelLabel = ang.funnel === 'fundo' ? 'FUNDO (Venda)' : ang.funnel === 'meio' ? 'MEIO (Conexão)' : 'TOPO (Alcance <30s)';
          const resolvedModelId = detectBestSeriesModelId({
            title: ang.title || '',
            funnel: ang.funnel || '',
            suggestedModelId: ang.modelId || '',
            bridge: topic.bubbleBridge || ''
          });
          const resolvedModelObj = SERIES_MODELS.find((m) => m.id === resolvedModelId);
          return `
            <div class="angle-item">
              <span class="angle-tag ${funnelTag}">${funnelLabel}${resolvedModelObj ? ` • ${escapeHtml(resolvedModelObj.code)}` : ''}</span>
              <div class="angle-title">${escapeHtml(ang.title)}</div>
              <div class="inline-controls mt-6">
                <button class="btn btn-secondary btn-sm use-trend-btn"
                  data-title="${escapeHtml(ang.title)}"
                  data-model="${escapeHtml(resolvedModelId)}"
                  data-funnel="${escapeHtml(ang.funnel || 'topo')}"
                  data-bridge="${escapeHtml(topic.bubbleBridge || '')}"
                  data-news-url="${escapeHtml(topic.sourceUrl || '')}"
                  data-news-title="${escapeHtml(topic.trendTitle || '')}"
                  data-news-source="${escapeHtml(topic.sourceName || '')}"
                  data-news-date="${escapeHtml(topic.publishedAt || '')}"
                  data-news-summary="${escapeHtml(topic.timingWhy || '')}">
                  🎬 Criar no Estúdio
                </button>
                <button type="button" class="btn btn-secondary btn-sm copy-briefing-btn"
                  data-title="${escapeHtml(ang.title)}"
                  data-model="${escapeHtml(resolvedModelObj?.code || resolvedModelId)}"
                  data-funnel="${escapeHtml(funnelLabel)}"
                  data-bridge="${escapeHtml(topic.bubbleBridge || '')}"
                  data-news-url="${escapeHtml(topic.sourceUrl || '')}"
                  data-news-title="${escapeHtml(topic.trendTitle || '')}"
                  data-news-source="${escapeHtml(topic.sourceName || '')}"
                  data-news-date="${escapeHtml(topic.publishedAt || '')}"
                  data-news-summary="${escapeHtml(topic.timingWhy || '')}">
                  📋 Briefing (Chat)
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
  }).join('');

  container.querySelectorAll('.use-trend-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearFactoryFields({ keepSeriesFree: true });
      setFactorySourceNews({
        url: btn.dataset.newsUrl || '',
        title: btn.dataset.newsTitle || '',
        sourceName: btn.dataset.newsSource || '',
        publishedAt: btn.dataset.newsDate || '',
        summary: btn.dataset.newsSummary || ''
      });
      const bestModelId = detectBestSeriesModelId({
        title: btn.dataset.title || '',
        funnel: btn.dataset.funnel || '',
        suggestedModelId: btn.dataset.model || '',
        bridge: btn.dataset.bridge || ''
      });
      const bestModelObj = SERIES_MODELS.find((m) => m.id === bestModelId);
      document.getElementById('f_modelSelect').value = bestModelId;
      document.getElementById('f_funnelStage').value = btn.dataset.funnel;
      document.getElementById('f_topic').value = btn.dataset.title;
      document.getElementById('f_qProblem').value = btn.dataset.bridge;
      updateModelRuleHint();
      switchTab('tab-factory', 'out-script');
      showToast(`Notícia anexada com modelo ${bestModelObj?.code || bestModelId}! Gere sem pasta ou escolha no Passo 1.`, 'ok');
    });
  });

  container.querySelectorAll('.copy-briefing-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const creator = getActiveCreator();
      const briefing = [
        `BRIEFING APROVADO PARA PRODUÇÃO (Instagram Agent / Antigravity)`,
        `Criador: ${creator?.name || ''} (${creator?.handle || ''}) | Nicho: ${creator?.niche || ''}`,
        `Fato real: ${btn.dataset.newsTitle} (${btn.dataset.newsSource || 'Portal'} · ${btn.dataset.newsDate || 'Recente'})`,
        btn.dataset.newsUrl ? `Link fonte: ${btn.dataset.newsUrl}` : '',
        `Resumo: ${btn.dataset.newsSummary || ''}`,
        `Ponte para a bolha: ${btn.dataset.bridge || ''}`,
        `Ângulo aprovado: ${btn.dataset.title || ''}`,
        `Funil & Modelo: ${btn.dataset.funnel || ''} · ${btn.dataset.model || ''}`,
        `Voz & Regras: PT-BR natural, zero travessões (—), proibido usar: ${creator?.forbiddenWords || 'oi gente'}`
      ].filter(Boolean).join('\n');
      await copyText(briefing);
    });
  });

  if (cached.sources && cached.sources.length) {
    sourcesBox.classList.remove('hidden');
    sourcesBox.innerHTML = `<strong>🔗 Notícias oficiais usadas do Google Notícias:</strong> ` +
      cached.sources.slice(0, 8).map((s) => `<a href="${escapeHtml(s.uri)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.title || s.uri)}</a>`).join(' • ');
  } else {
    sourcesBox.classList.add('hidden');
  }

  renderRadarPortal();
}

// ============================================================================
// TAB 3: FÁBRICA DE SÉRIES & ROTEIROS + ESTÚDIO DE CAPA 9:16
// ============================================================================

function renderFactoryContextBar() {
  const c = getActiveCreator();
  if (!c) return;
  const nameEl = document.getElementById('factoryCreatorContextName');
  const nicheEl = document.getElementById('factoryCreatorContextNiche');
  const bannerEl = document.getElementById('emptyProfileBanner');
  const quickFillBtn = document.getElementById('factoryQuickFillDnaBtn');

  if (nameEl) nameEl.textContent = `${c.name} (${c.handle || '@seuperfil'})`;
  if (nicheEl) nicheEl.textContent = c.niche ? `• ${c.niche}` : '• Nicho ainda em aberto';

  const hasCustomProfile = Boolean((c.niche || '').trim());
  const isNeutralPlaceholder = !hasCustomProfile && (!c.name || c.name === 'Meu Perfil');
  if (bannerEl) bannerEl.classList.toggle('hidden', hasCustomProfile);
  if (quickFillBtn) quickFillBtn.classList.toggle('hidden', isNeutralPlaceholder);
}

function renderSeriesPartsStrip() {
  const strip = document.getElementById('seriesPartsStrip');
  const seriesId = document.getElementById('f_seriesSelect').value;
  if (!strip) return;
  if (!seriesId) {
    strip.innerHTML = '';
    return;
  }

  const eps = state.episodes
    .filter((ep) => ep.seriesId === seriesId)
    .sort((a, b) => (Number(a.partNumber) || 0) - (Number(b.partNumber) || 0));

  const nextPart = eps.reduce((m, e) => Math.max(m, Number(e.partNumber) || 0), 0) + 1;

  strip.innerHTML = eps.map((ep) => {
    const isActive = ep.id === currentEditingEpisodeId;
    const hasScript = Boolean((ep.script || '').trim());
    return `
      <button type="button" class="part-pill ${isActive ? 'active' : ''} ${hasScript ? 'has-script' : ''}" data-ep-id="${ep.id}" title="${escapeHtml(ep.title)}">
        Parte ${ep.partNumber}
      </button>
    `;
  }).join('') + `
    <button type="button" class="part-pill ${!currentEditingEpisodeId ? 'active' : ''}" id="stripNewPartBtn">
      + Parte ${nextPart}
    </button>
  `;

  strip.querySelectorAll('[data-ep-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ep = state.episodes.find((item) => item.id === btn.dataset.epId);
      if (ep) loadEpisodeIntoFactory(ep);
    });
  });

  const newPartBtn = document.getElementById('stripNewPartBtn');
  if (newPartBtn) {
    newPartBtn.addEventListener('click', () => {
      clearFactoryFields();
    });
  }
}

function renderQuickFillFactory() {
  const creator = getActiveCreator();
  const chipsEl = document.getElementById('qfCreatorChips');
  const profSel = document.getElementById('qfProfSelect');

  if (chipsEl && creator) {
    const items = [];
    parseCreatorFieldItems(creator.pains, 'pain').forEach((line) =>
      items.push({ kind: 'pain', label: 'Dor', text: line, modelId: 'serie_03', funnel: 'topo' })
    );
    parseCreatorFieldItems(creator.desires, 'desire').forEach((line) =>
      items.push({ kind: 'desire', label: 'Desejo', text: line, modelId: 'serie_05', funnel: 'fundo' })
    );
    parseCreatorFieldItems(creator.objections, 'objection').forEach((line) =>
      items.push({ kind: 'objection', label: 'Objeção', text: line, modelId: 'codigo_viral', funnel: 'fundo' })
    );

    if (!items.length) {
      chipsEl.innerHTML = `<div class="muted-xs">Nenhuma dor ou desejo salvo ainda. Adicione abaixo ou configure seu Perfil.</div>`;
    } else {
      chipsEl.innerHTML = items.map((it) => `
        <div class="qf-chip-row">
          <button type="button" class="qf-chip" data-kind="${it.kind}" data-text="${escapeHtml(it.text)}" data-model="${it.modelId}" data-funnel="${it.funnel}">
            <span class="qf-chip-tag">${escapeHtml(it.label)}</span>${escapeHtml(it.text)}
          </button>
          <button type="button" class="qf-chip-del" data-kind="${it.kind}" data-text="${escapeHtml(it.text)}" title="Apagar este item do perfil">×</button>
        </div>
      `).join('');

      chipsEl.querySelectorAll('.qf-chip').forEach((btn) => {
        btn.addEventListener('click', () => {
          applyQuickFillChoiceToFactory(btn.dataset.kind, btn.dataset.text, btn.dataset.model, btn.dataset.funnel);
          showToast('Tema do Criador Ativo preenchido na Fábrica!', 'ok');
        });
      });

      chipsEl.querySelectorAll('.qf-chip-del').forEach((delBtn) => {
        delBtn.addEventListener('click', async () => {
          const active = getActiveCreator();
          if (removeCreatorFieldItem(active, delBtn.dataset.kind, delBtn.dataset.text)) {
            await persist();
            loadCreatorIntoForm();
            renderQuickFillFactory();
            showToast('Item removido deste perfil.', 'ok');
          }
        });
      });
    }
  }

  if (profSel) {
    if (creator?.professionId) {
      profSel.value = creator.professionId;
    }
    renderQuickFillProfIdeas(profSel.value);
  }
}

function applyQuickFillChoiceToFactory(kind, text, modelId, funnelStage) {
  document.getElementById('f_topic').value = text;
  document.getElementById('f_modelSelect').value = modelId;
  document.getElementById('f_funnelStage').value = funnelStage;
  if (kind === 'desire') {
    document.getElementById('f_qLifeChange').value = text;
  } else {
    document.getElementById('f_qProblem').value = text;
  }
  updateModelRuleHint();
}

async function handleAddCustomQuickFill() {
  const inputEl = document.getElementById('qfCustomInput');
  const typeEl = document.getElementById('qfCustomType');
  const text = (inputEl?.value || '').trim();
  const kind = typeEl?.value || 'pain';

  if (!text) {
    showToast('Escreva uma dor, desejo ou objeção antes de adicionar.', 'err');
    inputEl?.focus();
    return;
  }

  const preset = kind === 'desire'
    ? { modelId: 'serie_05', funnel: 'fundo' }
    : kind === 'objection'
    ? { modelId: 'codigo_viral', funnel: 'fundo' }
    : { modelId: 'serie_03', funnel: 'topo' };

  const active = getActiveCreator();
  addCreatorFieldItem(active, kind, text);
  applyQuickFillChoiceToFactory(kind, text, preset.modelId, preset.funnel);

  inputEl.value = '';
  await persist();
  loadCreatorIntoForm();
  renderQuickFillFactory();
  showToast('Item personalizado salvo no perfil e aplicado no roteiro!', 'ok');
}

function renderQuickFillProfIdeas(profId) {
  const box = document.getElementById('qfProfIdeas');
  const prof = PROFESSIONS.find((p) => p.id === profId) || PROFESSIONS[0];
  if (!box || !prof) return;

  const list = [];
  prof.series.forEach((s) => {
    (s.parts || []).forEach((pt, idx) => {
      list.push({ modelId: s.modelId, seriesTitle: s.title, partNumber: idx + 1, title: pt });
    });
  });

  box.innerHTML = list.map((item) => `
    <button type="button" class="qf-chip"
      data-topic="${escapeHtml(item.title)}"
      data-model="${item.modelId}"
      data-part="${item.partNumber}"
      data-series="${escapeHtml(item.seriesTitle)}">
      <span class="qf-chip-tag">P.${item.partNumber}</span>${escapeHtml(item.title)}
    </button>
  `).join('');

  box.querySelectorAll('.qf-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bestModelId = detectBestSeriesModelId({
        title: btn.dataset.topic || '',
        suggestedModelId: btn.dataset.model || ''
      });
      document.getElementById('f_topic').value = btn.dataset.topic;
      document.getElementById('f_modelSelect').value = bestModelId;
      document.getElementById('f_partNumber').value = btn.dataset.part;
      // Match existing series folder if imported
      const matchingSerie = getCreatorSeries().find((s) => s.name === btn.dataset.series);
      if (matchingSerie) {
        document.getElementById('f_seriesSelect').value = matchingSerie.id;
        document.getElementById('cov_seriesLabel').value = matchingSerie.name;
      }
      updateModelRuleHint();
      renderSeriesPartsStrip();
      showToast('Ideia da profissão preenchida!', 'ok');
    });
  });
}

function renderFactorySeriesSelect({ preserveSelection = true } = {}) {
  const sel = document.getElementById('f_seriesSelect');
  const prevVal = preserveSelection ? sel.value : '';
  const series = getCreatorSeries();

  sel.innerHTML = `<option value="">— Sem pasta definida (Roteiro avulso) —</option>` +
    series.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');

  if (prevVal && series.some((s) => s.id === prevVal)) {
    sel.value = prevVal;
  }
}

function setFactorySourceNews(newsObj = null) {
  const urlInput = document.getElementById('f_sourceNewsUrl');
  const openLink = document.getElementById('f_sourceNewsOpenLink');
  const clearBtn = document.getElementById('clearSourceNewsBtn');
  const preview = document.getElementById('f_sourceNewsPreview');

  const url = String(newsObj?.url || '').trim();
  if (newsObj && (url || newsObj.title)) {
    currentAttachedNews = {
      url,
      title: String(newsObj.title || '').trim(),
      sourceName: String(newsObj.sourceName || '').trim(),
      publishedAt: String(newsObj.publishedAt || '').trim(),
      summary: String(newsObj.summary || '').trim()
    };
  } else {
    currentAttachedNews = null;
  }

  if (urlInput) urlInput.value = url;
  if (openLink) {
    if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
      openLink.href = url;
      openLink.classList.remove('hidden');
    } else {
      openLink.href = '#';
      openLink.classList.add('hidden');
    }
  }
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !(currentAttachedNews || url));
  }
  if (preview) {
    if (currentAttachedNews?.title) {
      const metaParts = [currentAttachedNews.sourceName, currentAttachedNews.publishedAt].filter(Boolean).join(' • ');
      preview.innerHTML = `📌 <strong>${escapeHtml(currentAttachedNews.title)}</strong>${metaParts ? ` <span class="muted-xs">(${escapeHtml(metaParts)})</span>` : ''}`;
      preview.classList.remove('hidden');
    } else {
      preview.innerHTML = '';
      preview.classList.add('hidden');
    }
  }
  const sourceDetails = document.getElementById('sourceNewsDetails');
  if (sourceDetails) {
    sourceDetails.open = Boolean(currentAttachedNews || url);
  }
}

function getFactorySourceNews() {
  const typedUrl = document.getElementById('f_sourceNewsUrl')?.value.trim() || '';
  if (!typedUrl && !currentAttachedNews?.title) return null;
  return {
    url: typedUrl || currentAttachedNews?.url || '',
    title: currentAttachedNews?.title || '',
    sourceName: currentAttachedNews?.sourceName || '',
    publishedAt: currentAttachedNews?.publishedAt || '',
    summary: currentAttachedNews?.summary || ''
  };
}

function updateModelRuleHint() {
  const modelId = document.getElementById('f_modelSelect').value;
  const m = SERIES_MODELS.find((item) => item.id === modelId) || SERIES_MODELS[0];
  document.getElementById('modelRuleHint').innerHTML = `
    <strong>${escapeHtml(m.code)} (${escapeHtml(m.trigger)}):</strong> ${escapeHtml(m.nameRule)}<br/>
    <span class="muted-xs">Fluxo: ${escapeHtml(m.structureFlow)}</span>
  `;
}

function wireFactoryTab() {
  document.getElementById('factoryEditDnaBtn').addEventListener('click', () => {
    switchTab('tab-creator');
  });

  document.getElementById('emptyProfileSetupBtn')?.addEventListener('click', () => {
    switchTab('tab-library', 'lib-creator');
  });

  document.getElementById('factoryQuickFillDnaBtn').addEventListener('click', async () => {
    await handleQuickFillActiveCreator();
  });

  // Segmented Quick Fill mode toggle (Active Creator DNA vs 33 Professions)
  const modeCreatorBtn = document.getElementById('qfModeCreatorBtn');
  const modeProfBtn = document.getElementById('qfModeProfBtn');
  const creatorPanel = document.getElementById('qfCreatorPanel');
  const profPanel = document.getElementById('qfProfPanel');

  modeCreatorBtn.addEventListener('click', () => {
    modeCreatorBtn.classList.add('active');
    modeProfBtn.classList.remove('active');
    creatorPanel.classList.remove('hidden');
    profPanel.classList.add('hidden');
  });

  modeProfBtn.addEventListener('click', () => {
    modeProfBtn.classList.add('active');
    modeCreatorBtn.classList.remove('active');
    profPanel.classList.remove('hidden');
    creatorPanel.classList.add('hidden');
  });

  document.getElementById('qfProfSelect').addEventListener('change', (e) => {
    renderQuickFillProfIdeas(e.target.value);
  });

  document.getElementById('qfAddCustomBtn').addEventListener('click', handleAddCustomQuickFill);
  document.getElementById('qfCustomInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddCustomQuickFill();
    }
  });

  document.getElementById('qfFillFromCreatorBtn').addEventListener('click', () => {
    const creator = getActiveCreator();
    if (!creator) return;
    // Prefer a pending idea episode of active creator, else cycle pains/desires
    const pendingEp = getCreatorEpisodes().find((ep) => !(ep.script || '').trim());
    if (pendingEp) {
      loadEpisodeIntoFactory(pendingEp);
      showToast(`Ideia pendente carregada: "${pendingEp.title.slice(0, 40)}..."`, 'ok');
      return;
    }

    const firstPain = String(creator.pains || '')
      .split('\n')
      .map((l) => l.replace(/^\d+[\.\)\-\s]+/, '').trim())
      .filter(Boolean)[0];
    const firstDesire = String(creator.desires || '')
      .split('\n')
      .map((l) => l.replace(/^\d+[\.\)\-\s]+/, '').trim())
      .filter(Boolean)[0];

    document.getElementById('f_topic').value = firstPain || creator.positioning || `Dica prática de ${creator.niche || 'seu nicho'}`;
    document.getElementById('f_qProblem').value = firstPain || creator.positioning || '';
    document.getElementById('f_qLearn').value = creator.product ? `Um ajuste simples antes de buscar ${creator.product}` : 'Uma orientação prática e imediata';
    document.getElementById('f_qLifeChange').value = firstDesire || 'Mais resultado sem complicação';
    showToast('Dor, contexto e 3 perguntas preenchidos com o Criador Ativo!', 'ok');
  });

  document.getElementById('f_modelSelect').addEventListener('change', updateModelRuleHint);

  document.getElementById('f_partNumber').addEventListener('input', (e) => {
    e.target.dataset.manual = e.target.value.trim() ? '1' : '';
    updateCoverPreview();
  });

  document.getElementById('f_sourceNewsUrl').addEventListener('input', (e) => {
    const val = e.target.value.trim();
    const openLink = document.getElementById('f_sourceNewsOpenLink');
    const clearBtn = document.getElementById('clearSourceNewsBtn');
    if (openLink) {
      if (val.startsWith('http://') || val.startsWith('https://')) {
        openLink.href = val;
        openLink.classList.remove('hidden');
      } else {
        openLink.href = '#';
        openLink.classList.add('hidden');
      }
    }
    if (clearBtn) {
      clearBtn.classList.toggle('hidden', !(val || currentAttachedNews?.title));
    }
  });

  document.getElementById('clearSourceNewsBtn').addEventListener('click', () => {
    setFactorySourceNews(null);
    showToast('Notícia de referência removida.', 'ok');
  });

  document.getElementById('f_seriesSelect').addEventListener('change', (e) => {
    document.getElementById('trendSeriesNotice')?.classList.add('hidden');
    const serie = state.series.find((s) => s.id === e.target.value);
    const partEl = document.getElementById('f_partNumber');
    if (serie) {
      currentEditingEpisodeId = null;
      document.getElementById('f_modelSelect').value = serie.modelId || 'serie_01';
      updateModelRuleHint();
      const eps = state.episodes.filter((ep) => ep.seriesId === serie.id);
      const maxPart = eps.reduce((max, ep) => Math.max(max, Number(ep.partNumber) || 0), 0);
      if (partEl.dataset.manual !== '1' || !partEl.value.trim()) {
        partEl.value = maxPart + 1;
      }
      document.getElementById('cov_seriesLabel').value = serie.name;
      renderSeriesPartsStrip();
      updateCoverPreview();
    } else {
      partEl.value = '';
      partEl.dataset.manual = '';
      document.getElementById('cov_seriesLabel').value = '';
      renderSeriesPartsStrip();
      updateCoverPreview();
    }
  });

  // Quick New Series Folder
  document.getElementById('quickNewSeriesBtn').addEventListener('click', () => {
    document.getElementById('newSeriesBox').classList.toggle('hidden');
  });
  document.getElementById('cancelNewSeriesBtn').addEventListener('click', () => {
    document.getElementById('newSeriesBox').classList.add('hidden');
  });
  document.getElementById('confirmNewSeriesBtn').addEventListener('click', async () => {
    const name = document.getElementById('ns_name').value.trim();
    const modelId = document.getElementById('ns_model').value;
    if (!name) {
      showToast('Digite um nome para a nova série.', 'err');
      return;
    }
    const newId = uid('serie');
    state.series.push({
      id: newId,
      creatorId: getActiveCreator().id,
      name,
      modelId,
      description: '',
      color: getActiveCreator().brandColor || '#8B5CF6',
      createdAt: new Date().toISOString()
    });
    await persist();
    renderFactorySeriesSelect({ preserveSelection: false });
    document.getElementById('f_seriesSelect').value = newId;
    document.getElementById('f_modelSelect').value = modelId;
    document.getElementById('trendSeriesNotice')?.classList.add('hidden');
    const partEl = document.getElementById('f_partNumber');
    if (partEl.dataset.manual !== '1' || !partEl.value.trim()) {
      partEl.value = 1;
    }
    document.getElementById('cov_seriesLabel').value = name;
    document.getElementById('ns_name').value = '';
    document.getElementById('newSeriesBox').classList.add('hidden');
    updateModelRuleHint();
    renderSeriesPartsStrip();
    renderSeriesFolders();
    updateCoverPreview();
    showToast(`Pasta "${name}" criada!`, 'ok');
  });

  // Suggest 5 Part ideas
  document.getElementById('suggestIdeasBtn').addEventListener('click', async () => {
    const btn = document.getElementById('suggestIdeasBtn');
    const box = document.getElementById('ideasSuggestionBox');
    try {
      const seriesId = document.getElementById('f_seriesSelect').value;
      const serie = state.series.find((s) => s.id === seriesId);
      const existingTitles = state.episodes.filter((e) => e.seriesId === seriesId).map((e) => e.title);
      const res = await runWithStatusTicker(btn, 'Gerando ideias...', (onStatus) =>
        generateSeriesIdeas({
          creator: getActiveCreator(),
          modelId: document.getElementById('f_modelSelect').value,
          seriesName: serie?.name || 'Minha Série',
          existingTitles,
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );

      box.classList.remove('hidden');
      box.innerHTML = `<div class="muted-xs">Clique em uma ideia para preencher automaticamente:</div>` +
        (res.ideas || []).map((idea) => `
          <button class="idea-pick"
            data-topic="${escapeHtml(idea.topic)}"
            data-p="${escapeHtml(idea.problem)}"
            data-l="${escapeHtml(idea.learn)}"
            data-c="${escapeHtml(idea.lifeChange)}">
            <strong>💡 ${escapeHtml(idea.topic)}</strong>
          </button>
        `).join('');

      box.querySelectorAll('.idea-pick').forEach((pBtn) => {
        pBtn.addEventListener('click', () => {
          document.getElementById('f_topic').value = pBtn.dataset.topic;
          document.getElementById('f_qProblem').value = pBtn.dataset.p;
          document.getElementById('f_qLearn').value = pBtn.dataset.l;
          document.getElementById('f_qLifeChange').value = pBtn.dataset.c;
          if (!document.getElementById('f_seriesSelect').value) {
            document.getElementById('f_modelSelect').value = detectBestSeriesModelId({
              title: pBtn.dataset.topic || '',
              suggestedModelId: document.getElementById('f_modelSelect').value,
              bridge: pBtn.dataset.p || ''
            });
            updateModelRuleHint();
          }
          box.classList.add('hidden');
        });
      });
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  // 26 Hook Formulas Interactive Picker (0 API)
  document.getElementById('pickViralHookBtn')?.addEventListener('click', () => {
    const picker = document.getElementById('hookPickerBox');
    if (!picker) return;
    if (picker.classList.contains('hidden')) {
      renderHookFormulaDrawer();
      picker.classList.remove('hidden');
    } else {
      picker.classList.add('hidden');
    }
  });

  document.getElementById('closeHookPickerBtn')?.addEventListener('click', () => {
    document.getElementById('hookPickerBox')?.classList.add('hidden');
  });

  // Generate Complete Episode
  document.getElementById('generateEpisodeBtn').addEventListener('click', handleGenerateEpisode);

  // Script, On-Screen & Caption live intelligence (0 API)
  document.getElementById('o_script').addEventListener('input', (e) => {
    updateScriptTimerBadge();
    const clubInput = document.getElementById('club_scriptInput');
    if (clubInput) clubInput.value = e.target.value;
    updateTeleprompterText(e.target.value);
  });

  document.getElementById('o_onScreenText')?.addEventListener('input', updateScriptIntelligenceUI);
  document.getElementById('o_caption')?.addEventListener('input', updateCaptionLinterUI);
  document.getElementById('cap_jobSelect')?.addEventListener('change', updateCaptionLinterUI);
  document.getElementById('cap_keywordsInput')?.addEventListener('input', updateCaptionLinterUI);

  document.getElementById('humanizeScriptBtn')?.addEventListener('click', () => {
    const scriptEl = document.getElementById('o_script');
    const captionEl = document.getElementById('o_caption');
    const creator = getActiveCreator();
    const scriptRes = humanizeTextPtBr(scriptEl.value, creator?.forbiddenWords || '');
    const captionRes = humanizeTextPtBr(captionEl.value, creator?.forbiddenWords || '');
    scriptEl.value = scriptRes.text;
    captionEl.value = captionRes.text;
    const clubInput = document.getElementById('club_scriptInput');
    if (clubInput) clubInput.value = scriptRes.text;
    updateTeleprompterText(scriptRes.text);
    updateScriptTimerBadge();
    updateCaptionLinterUI();
    const totalFixes = (scriptRes.changes?.length || 0) + (captionRes.changes?.length || 0);
    showToast(
      totalFixes
        ? `Humanizado em PT-BR (${totalFixes} ajustes de linguagem/pontuação aplicados)!`
        : 'Roteiro e legenda já estão limpos em PT-BR natural!',
      'ok'
    );
  });

  document.getElementById('copyTeleprompterBtn')?.addEventListener('click', async () => {
    const clean = stripScriptForTeleprompter(document.getElementById('o_script').value);
    if (!clean) {
      showToast('Gere ou escreva um roteiro primeiro.', 'err');
      return;
    }
    await copyText(clean);
    showToast('Roteiro limpo (sem colchetes) copiado para Teleprompter!', 'ok');
  });

  // Selected headline syncs with Cover Studio & Hook Score
  document.getElementById('o_selectedHeadline').addEventListener('input', (e) => {
    document.getElementById('cov_headline').value = e.target.value;
    syncHeadlineSpansAfterTextChange(e.target.value);
    renderCoverWordChips();
    updateCoverPreview();
    updateHeadlineHookScore();
  });

  // Cover Studio live inputs & advanced typography
  wireCoverStudioAdvancedControls();

  document.getElementById('cov_uploadBg').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      currentCoverBgDataUrl = reader.result;
      updateCoverPreview();
      showToast('Foto aplicada no fundo da capa!', 'ok');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('cov_clearBgBtn').addEventListener('click', () => {
    currentCoverBgDataUrl = '';
    updateCoverPreview();
  });

  document.getElementById('generateCoverAiBgBtn').addEventListener('click', async () => {
    const btn = document.getElementById('generateCoverAiBgBtn');
    const diagBox = document.getElementById('coverAiBgDiagBox');
    const prompt = document.getElementById('o_coverImagePrompt').value.trim() || document.getElementById('cov_headline').value;
    if (diagBox) diagBox.classList.add('hidden');

    try {
      const result = await runWithStatusTicker(
        btn,
        'Gerando imagem IA...',
        (onStatus) => generateCoverBackground({
          imagePrompt: prompt,
          apiKey: state.settings.geminiKey,
          onStatus
        }),
        { showModelName: false }
      );
      currentCoverBgDataUrl = typeof result === 'string' ? result : (result?.dataUrl || '');
      await updateCoverPreview();
      const usedLabel = typeof result === 'object' && result?.modelUsed ? ` via ${result.modelUsed}` : '';
      showToast(`Fundo gerado por IA${usedLabel} e aplicado à capa 9:16!`, 'ok');
    } catch (err) {
      showToast(err.message, 'err');
      if (diagBox) {
        const diags = Array.isArray(err?.diagnostics) ? err.diagnostics : [];
        const discovered = Array.isArray(err?.discoveredImageModels) ? err.discoveredImageModels : [];
        const diagListHtml = diags.length
          ? `<details class="mt-8"><summary class="muted-xs" style="cursor:pointer;font-weight:700;">🔍 Ver diagnóstico técnico (${diags.length} tentativa(s))</summary>
              <div class="cov-diag-list mt-6">
                ${discovered.length ? `<div class="muted-xs"><strong>Modelos de imagem listados na chave:</strong> ${escapeHtml(discovered.join(', '))}</div>` : `<div class="muted-xs"><strong>Modelos de imagem listados na chave:</strong> nenhum listado no endpoint /v1beta/models</div>`}
                ${diags.slice(0, 8).map((d) => `<div class="cov-diag-item"><code>${escapeHtml(d.model)}${escapeHtml(d.endpoint)}</code> · HTTP ${escapeHtml(String(d.status))} — ${escapeHtml(String(d.message).slice(0, 180))}</div>`).join('')}
              </div>
            </details>`
          : '';
        diagBox.innerHTML = `
          <div class="muted-xs" style="color:var(--red);font-weight:700;">⚠️ Geração de Imagem via API indisponível nesta chave</div>
          <p class="muted-xs mt-6">${escapeHtml(err.message)}</p>
          <div class="inline-controls mt-8">
            <a href="https://gemini.google.com" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-xs">↗ Abrir Gemini App (Grátis)</a>
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-xs">↗ Verificar Faturamento AI Studio</a>
          </div>
          ${diagListHtml}
        `;
        diagBox.classList.remove('hidden');
      }
    }
  });

  document.getElementById('downloadCoverBtn').addEventListener('click', async () => {
    const btn = document.getElementById('downloadCoverBtn');
    btn.disabled = true;
    try {
      const opts = getCoverOptions();
      const { dataUrl, blob } = await renderCleanCoverExport(opts);
      const part = document.getElementById('f_partNumber').value || 1;
      const filename = opts.backgroundOnly ? `fundo-capa-parte-${part}.png` : `capa-reels-parte-${part}.png`;
      const result = await saveCoverImage({ blob, dataUrl, filename });

      if (result.method === 'share') {
        showToast('Toque em "Salvar Imagem" para salvar no Rolo da Câmera!', 'ok');
      } else if (result.method === 'fallback_modal') {
        lastCoverExportFallback = { blob: result.blob, dataUrl, filename };
        document.getElementById('coverExportImg').src = dataUrl;
        document.getElementById('coverExportModal').classList.remove('hidden');
      } else if (result.method === 'download') {
        showToast(opts.backgroundOnly ? 'Fundo limpo 1080×1920 PNG salvo!' : 'Capa 1080×1920 PNG salva sem guia de área segura!', 'ok');
      }
    } finally {
      btn.disabled = false;
    }
  });

  // Save Episode into Series Folder
  document.getElementById('saveEpisodeBtn').addEventListener('click', () => saveCurrentEpisode({ silent: false }));
  document.getElementById('newEpisodeBlankBtn').addEventListener('click', () => {
    clearFactoryFields();
    showToast('Pronto para criar um novo episódio!', 'ok');
  });

  // Send to Teleprompter / Club (sub-aba dedicada out-club)
  document.getElementById('sendToTeleprompterBtn').addEventListener('click', () => {
    const script = document.getElementById('o_script').value;
    const clubEl = document.getElementById('club_scriptInput');
    if (clubEl) clubEl.value = script;
    updateTeleprompterText(script);
    switchTab('tab-factory', 'out-club');
    document.getElementById('teleprompterCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('sendToClubBtn').addEventListener('click', () => {
    const script = document.getElementById('o_script').value;
    const clubEl = document.getElementById('club_scriptInput');
    if (clubEl) clubEl.value = script;
    updateTeleprompterText(script);
    switchTab('tab-factory', 'out-club');
    document.getElementById('clubAnalysisCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const hasAutoResult = !document.getElementById('clubResultBox')?.classList.contains('hidden');
    if (!hasAutoResult && script.trim()) {
      document.getElementById('runClubAnalysisBtn').click();
    }
  });
}

async function handleGenerateEpisode() {
  const btn = document.getElementById('generateEpisodeBtn');

  try {
    const activeCreator = getActiveCreator();
    const seriesSel = document.getElementById('f_seriesSelect');
    const seriesId = seriesSel.value || '';
    const serie = seriesId ? state.series.find((s) => s.id === seriesId) : null;
    const partInput = document.getElementById('f_partNumber');

    let partNumber = null;
    if (serie) {
      partNumber = Number(partInput.value);
      if (!partNumber || partNumber < 1) {
        const eps = state.episodes.filter((ep) => ep.seriesId === seriesId);
        partNumber = eps.reduce((max, ep) => Math.max(max, Number(ep.partNumber) || 0), 0) + 1;
        partInput.value = partNumber;
      }
    } else if (partInput.value.trim()) {
      partNumber = Math.max(1, Number(partInput.value));
    }

    const modelId = document.getElementById('f_modelSelect').value;
    const sourceNews = getFactorySourceNews();

    const generated = await runWithStatusTicker(btn, 'Gerando pacote completo...', (onStatus) =>
      generateCompleteEpisode({
        creator: activeCreator,
        modelId,
        seriesName: serie?.name || '',
        partNumber,
        topic: document.getElementById('f_topic').value.trim(),
        funnelStage: document.getElementById('f_funnelStage').value,
        viralGoal: document.getElementById('f_viralGoal').value,
        validation: {
          problem: document.getElementById('f_qProblem').value.trim(),
          learn: document.getElementById('f_qLearn').value.trim(),
          lifeChange: document.getElementById('f_qLifeChange').value.trim()
        },
        customInstructions: document.getElementById('f_customInstructions')?.value.trim() || '',
        sourceNews,
        driveWebhookUrl: getEffectiveDriveWebhook(state, activeCreator),
        apiKey: state.settings.geminiKey,
        modelName: state.settings.geminiModel,
        autoRoute: state.settings.autoRouteModel !== false,
        onStatus
      })
    );

    document.getElementById('o_title').value = generated.title || '';
    document.getElementById('o_onScreenText').value = generated.onScreenText || '';
    document.getElementById('o_script').value = generated.script || '';
    document.getElementById('o_caption').value = generated.caption || '';
    document.getElementById('o_editingPrompt').value = generated.editingPrompt || '';
    document.getElementById('o_coverImagePrompt').value = generated.coverImagePrompt || '';

    const clubInputEl = document.getElementById('club_scriptInput');
    if (clubInputEl) clubInputEl.value = generated.script || '';
    updateTeleprompterText(generated.teleprompterScript || generated.script || '');
    renderClubAuditSummary(generated.clubAudit || null, generated.generatedBy);

    if (generated.validation) {
      document.getElementById('f_qProblem').value = generated.validation.problem || '';
      document.getElementById('f_qLearn').value = generated.validation.learn || '';
      document.getElementById('f_qLifeChange').value = generated.validation.lifeChange || '';
    }

    renderHeadlineChips(generated.headlines || []);
    const primaryHeadline = (generated.headlines && generated.headlines[0]) || generated.title || '';
    document.getElementById('o_selectedHeadline').value = primaryHeadline;
    document.getElementById('cov_headline').value = primaryHeadline;
    document.getElementById('cov_seriesLabel').value = serie?.name || '';
    document.getElementById('trendSeriesNotice')?.classList.add('hidden');
    coverHeadlineSpans = [];
    activeCoverSelection = null;
    renderCoverWordChips();
    renderCoverSelectionPanel();

    updateScriptTimerBadge();
    updateHeadlineHookScore();
    updateCaptionLinterUI();
    await updateCoverPreview();

    // Auto-save into the series folder or "Sem Pasta Definida" immediately after generation
    const saved = await saveCurrentEpisode({ silent: true });

    // Activate Roteiro & Headlines output tab and scroll into view on narrow screens
    const outPanel = document.querySelector('#tab-factory .factory-output');
    if (outPanel) {
      outPanel.querySelectorAll('.subtab').forEach((b) => b.classList.toggle('active', b.dataset.subtab === 'out-script'));
      outPanel.querySelectorAll('.subtab-panel').forEach((p) => p.classList.toggle('active', p.id === 'out-script'));
      if (window.innerWidth <= 1080) {
        outPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }

    const savedSuffix = saved
      ? (serie ? ` e salvo na pasta "${serie.name}" (Parte ${partNumber})!` : ' e salvo em "Sem Pasta Definida"!')
      : '!';
    if (generated.fallbackReason) {
      showToast(`Google Gemini em pico de demanda — gerado via Contingência${savedSuffix}`, 'ok');
    } else if (generated.fellBackFrom) {
      showToast(`${formatModelDisplayName(generated.fellBackFrom)} ocupado — pacote gerado via ${generated.generatedBy}${savedSuffix}`, 'ok');
    } else {
      showToast(`Pacote + Auditoria Clube IA gerado via ${generated.generatedBy}${savedSuffix}`, 'ok');
    }
  } catch (err) {
    showToast(`Erro ao gerar roteiro: ${err.message}`, 'err');
  }
}

function renderHeadlineChips(headlines) {
  const container = document.getElementById('headlinesChips');
  if (!headlines || !headlines.length) {
    container.innerHTML = '';
    return;
  }
  container.innerHTML = headlines.map((h, i) => `
    <button type="button" class="headline-chip ${i === 0 ? 'selected' : ''}" data-hl="${escapeHtml(h)}">
      ${i + 1}. ${escapeHtml(h)}
    </button>
  `).join('');

  container.querySelectorAll('.headline-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.headline-chip').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      document.getElementById('o_selectedHeadline').value = btn.dataset.hl;
      document.getElementById('cov_headline').value = btn.dataset.hl;
      coverHeadlineSpans = [];
      activeCoverSelection = null;
      renderCoverWordChips();
      renderCoverSelectionPanel();
      updateCoverPreview();
      updateHeadlineHookScore();
    });
  });
}

function updateScriptTimerBadge() {
  const { words, secs } = computeScriptMetrics(document.getElementById('o_script').value);
  const badge = document.getElementById('scriptTimerBadge');
  badge.textContent = `~${words} palavras • ~${secs}s`;
  badge.style.color = secs > 60 ? 'var(--red)' : 'var(--soft-accent)';
  updateScriptIntelligenceUI();
}

function applyCoverTemplateDefaults(templateId, { preserveSpans = true } = {}) {
  const accent = getActiveCreator()?.brandColor || '#8B5CF6';
  const def = getTemplateDefaultStyle(templateId, accent);
  coverGlobalStyle = {
    fontFamily: def.fontFamily,
    fontSize: def.fontSize,
    color: def.color,
    bold: def.bold,
    italic: def.italic,
    underline: def.underline,
    letterSpacing: def.letterSpacing,
    lineHeight: def.lineHeight,
    textTransform: def.textTransform,
    strokeColor: def.strokeColor,
    strokeWidth: def.strokeWidth
  };
  coverBadgeStyle = {
    color: def.badgeColor,
    opacity: def.badgeOpacity,
    textColor: def.badgeTextColor
  };
  coverColorManuallyEdited = false;
  if (!preserveSpans) {
    coverHeadlineSpans = [];
    activeCoverSelection = null;
  }
  syncCoverControlsFromState();
}

function syncCoverControlsFromState() {
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && val !== undefined && val !== null) el.value = String(val);
  };
  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  const setActive = (id, on) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('active', Boolean(on));
  };

  setVal('cov_fontFamily', coverGlobalStyle.fontFamily);
  setVal('cov_textTransform', coverGlobalStyle.textTransform);
  setVal('cov_textColor', coverGlobalStyle.color);
  setVal('cov_fontSize', coverGlobalStyle.fontSize);
  setText('cov_fontSizeVal', `${coverGlobalStyle.fontSize}px`);
  setVal('cov_letterSpacing', coverGlobalStyle.letterSpacing);
  setText('cov_letterSpacingVal', `${coverGlobalStyle.letterSpacing}px`);
  setVal('cov_lineHeight', coverGlobalStyle.lineHeight);
  setText('cov_lineHeightVal', `${Number(coverGlobalStyle.lineHeight).toFixed(2)}x`);
  setVal('cov_strokeColor', coverGlobalStyle.strokeColor);
  setVal('cov_strokeWidth', coverGlobalStyle.strokeWidth);
  setText('cov_strokeWidthVal', `${coverGlobalStyle.strokeWidth}px`);

  setActive('cov_boldBtn', coverGlobalStyle.bold);
  setActive('cov_italicBtn', coverGlobalStyle.italic);
  setActive('cov_underlineBtn', coverGlobalStyle.underline);

  setVal('cov_badgeColor', coverBadgeStyle.color);
  setVal('cov_badgeTextColor', coverBadgeStyle.textColor);
  setVal('cov_badgeOpacity', coverBadgeStyle.opacity);
  setText('cov_badgeOpacityVal', `${coverBadgeStyle.opacity}%`);
}

function extractHeadlineWords(text = '') {
  const words = [];
  const regex = /\S+/g;
  let m;
  while ((m = regex.exec(String(text || ''))) !== null) {
    words.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  }
  return words;
}

function syncHeadlineSpansAfterTextChange(newText = '') {
  const str = String(newText || '');
  if (!coverHeadlineSpans.length) return;
  const updated = [];
  for (const sp of coverHeadlineSpans) {
    const needle = String(sp.text || '').trim();
    if (!needle) continue;
    // Procura ocorrência mais próxima do índice original
    let bestIdx = -1;
    let bestDist = Infinity;
    let searchFrom = 0;
    while (searchFrom < str.length) {
      const idx = str.indexOf(needle, searchFrom);
      if (idx === -1) break;
      const dist = Math.abs(idx - (sp.start || 0));
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
      searchFrom = idx + 1;
    }
    if (bestIdx !== -1) {
      updated.push({ ...sp, start: bestIdx, end: bestIdx + needle.length, text: needle });
    }
  }
  coverHeadlineSpans = updated;
  if (activeCoverSelection) {
    const selTxt = str.slice(activeCoverSelection.start, activeCoverSelection.end);
    if (!selTxt.trim()) activeCoverSelection = null;
    else activeCoverSelection.text = selTxt;
  }
}

function findSpanForSelection(sel) {
  if (!sel) return null;
  return coverHeadlineSpans.find((sp) => sp.start === sel.start && sp.end === sel.end)
    || coverHeadlineSpans.find((sp) => sp.end > sel.start && sp.start < sel.end)
    || null;
}

function renderCoverWordChips() {
  const box = document.getElementById('cov_wordChips');
  const ta = document.getElementById('cov_headline');
  if (!box || !ta) return;

  const words = extractHeadlineWords(ta.value);
  if (!words.length) {
    box.innerHTML = `<span class="muted-xs">Digite uma headline acima para selecionar palavras.</span>`;
    return;
  }

  box.innerHTML = words.map((w) => {
    const span = coverHeadlineSpans.find((sp) => sp.end > w.start && sp.start < w.end);
    const isSelected = activeCoverSelection && activeCoverSelection.end > w.start && activeCoverSelection.start < w.end;
    const dot = span?.color ? `<span class="cov-word-dot" style="background:${escapeHtml(span.color)}"></span>` : '';
    return `<button type="button" class="cov-word-chip ${isSelected ? 'selected' : ''} ${span ? 'styled' : ''}" data-start="${w.start}" data-end="${w.end}">${dot}${escapeHtml(w.word)}</button>`;
  }).join('');

  box.querySelectorAll('.cov-word-chip').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const wStart = Number(btn.dataset.start);
      const wEnd = Number(btn.dataset.end);
      let start = wStart;
      let end = wEnd;
      if (e.shiftKey && activeCoverSelection) {
        start = Math.min(activeCoverSelection.start, wStart);
        end = Math.max(activeCoverSelection.end, wEnd);
      }
      ta.focus();
      try { ta.setSelectionRange(start, end); } catch (_) {}
      setActiveCoverSelection(start, end);
    });
  });
}

function setActiveCoverSelection(start, end) {
  const ta = document.getElementById('cov_headline');
  if (!ta) return;
  const s = Math.max(0, Number(start) || 0);
  const e = Math.min(ta.value.length, Number(end) || 0);
  const text = ta.value.slice(s, e).trim();
  if (!text || e <= s) {
    activeCoverSelection = null;
  } else {
    // Ajusta limites removendo espaços nas pontas
    const rawSlice = ta.value.slice(s, e);
    const leadSpaces = rawSlice.length - rawSlice.trimStart().length;
    const trailSpaces = rawSlice.length - rawSlice.trimEnd().length;
    activeCoverSelection = {
      start: s + leadSpaces,
      end: e - trailSpaces,
      text
    };
  }
  renderCoverWordChips();
  renderCoverSelectionPanel();
}

function renderCoverSelectionPanel() {
  const labelEl = document.getElementById('cov_selectionLabel');
  const controlsEl = document.getElementById('cov_selectionControls');
  const emptyEl = document.getElementById('cov_selectionEmptyHint');
  const summaryBar = document.getElementById('cov_spansSummaryBar');
  const countLabel = document.getElementById('cov_spansCountLabel');
  if (!labelEl || !controlsEl || !emptyEl) return;

  if (summaryBar && countLabel) {
    summaryBar.classList.toggle('hidden', coverHeadlineSpans.length === 0);
    countLabel.textContent = `${coverHeadlineSpans.length} destaque(s) personalizado(s) ativo(s)`;
  }

  if (!activeCoverSelection) {
    labelEl.textContent = 'Nenhuma seleção';
    controlsEl.classList.add('hidden');
    emptyEl.classList.remove('hidden');
    return;
  }

  labelEl.textContent = `"${activeCoverSelection.text.slice(0, 26)}"`;
  controlsEl.classList.remove('hidden');
  emptyEl.classList.add('hidden');

  const existing = findSpanForSelection(activeCoverSelection);
  const selColor = existing?.color || '#FFE600';
  const selBold = typeof existing?.bold === 'boolean' ? existing.bold : coverGlobalStyle.bold;
  const selItalic = typeof existing?.italic === 'boolean' ? existing.italic : coverGlobalStyle.italic;
  const selUnderline = typeof existing?.underline === 'boolean' ? existing.underline : coverGlobalStyle.underline;
  const selScale = existing?.sizeScale || 100;
  const selStrokeColor = existing?.strokeColor || coverGlobalStyle.strokeColor || '#000000';
  const selStrokeWidth = typeof existing?.strokeWidth === 'number' ? existing.strokeWidth : (coverGlobalStyle.strokeWidth || 0);

  document.getElementById('cov_selColor').value = selColor;
  document.getElementById('cov_selBoldBtn').classList.toggle('active', Boolean(selBold));
  document.getElementById('cov_selItalicBtn').classList.toggle('active', Boolean(selItalic));
  document.getElementById('cov_selUnderlineBtn').classList.toggle('active', Boolean(selUnderline));
  document.getElementById('cov_selSizeScale').value = String(selScale);
  document.getElementById('cov_selSizeScaleVal').textContent = `${selScale}%`;
  document.getElementById('cov_selStrokeColor').value = selStrokeColor;
  document.getElementById('cov_selStrokeWidth').value = String(selStrokeWidth);
  document.getElementById('cov_selStrokeWidthVal').textContent = `${selStrokeWidth}px`;
}

function upsertActiveCoverSpan(patch = {}) {
  if (!activeCoverSelection) return;
  const { start, end, text } = activeCoverSelection;
  let existing = coverHeadlineSpans.find((sp) => sp.start === start && sp.end === end);
  if (!existing) {
    // Remove spans totalmente contidos na nova seleção para evitar conflito
    coverHeadlineSpans = coverHeadlineSpans.filter((sp) => !(sp.start >= start && sp.end <= end));
    existing = {
      start,
      end,
      text,
      color: document.getElementById('cov_selColor')?.value || '#FFE600',
      bold: document.getElementById('cov_selBoldBtn')?.classList.contains('active') ?? true,
      italic: document.getElementById('cov_selItalicBtn')?.classList.contains('active') ?? false,
      underline: document.getElementById('cov_selUnderlineBtn')?.classList.contains('active') ?? false,
      sizeScale: Number(document.getElementById('cov_selSizeScale')?.value || 100),
      strokeColor: document.getElementById('cov_selStrokeColor')?.value || '#000000',
      strokeWidth: Number(document.getElementById('cov_selStrokeWidth')?.value || 0)
    };
    coverHeadlineSpans.push(existing);
  }
  Object.assign(existing, patch, { start, end, text });
  renderCoverWordChips();
  renderCoverSelectionPanel();
  updateCoverPreview();
}

function wireCoverStudioAdvancedControls() {
  const hlInput = document.getElementById('cov_headline');
  if (hlInput) {
    hlInput.addEventListener('input', () => {
      syncHeadlineSpansAfterTextChange(hlInput.value);
      renderCoverWordChips();
      renderCoverSelectionPanel();
      updateCoverPreview();
    });
    const captureSelection = () => {
      if (hlInput.selectionEnd > hlInput.selectionStart) {
        setActiveCoverSelection(hlInput.selectionStart, hlInput.selectionEnd);
      }
    };
    hlInput.addEventListener('select', captureSelection);
    hlInput.addEventListener('mouseup', captureSelection);
    hlInput.addEventListener('keyup', captureSelection);
  }

  // Template switch applies signature layout + typography + badge defaults
  document.getElementById('cov_template')?.addEventListener('change', (e) => {
    applyCoverTemplateDefaults(e.target.value, { preserveSpans: true });
    updateCoverPreview();
  });

  document.getElementById('cov_resetStyleBtn')?.addEventListener('click', () => {
    const tpl = document.getElementById('cov_template')?.value || 'apple_light';
    applyCoverTemplateDefaults(tpl, { preserveSpans: false });
    renderCoverWordChips();
    renderCoverSelectionPanel();
    updateCoverPreview();
    showToast('Tipografia e selo restaurados para o padrão do estilo!', 'ok');
  });

  // Basic live controls
  ['cov_seriesLabel', 'cov_safeZoneToggle', 'cov_backgroundOnlyToggle'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', updateCoverPreview);
    el.addEventListener('change', updateCoverPreview);
  });

  // Global Headline Typography controls
  document.getElementById('cov_fontFamily')?.addEventListener('change', (e) => {
    coverGlobalStyle.fontFamily = e.target.value;
    updateCoverPreview();
  });
  document.getElementById('cov_textTransform')?.addEventListener('change', (e) => {
    coverGlobalStyle.textTransform = e.target.value;
    updateCoverPreview();
  });
  document.getElementById('cov_textColor')?.addEventListener('input', (e) => {
    coverGlobalStyle.color = e.target.value;
    coverColorManuallyEdited = true;
    updateCoverPreview();
  });
  document.getElementById('cov_fontSize')?.addEventListener('input', (e) => {
    coverGlobalStyle.fontSize = Number(e.target.value);
    document.getElementById('cov_fontSizeVal').textContent = `${coverGlobalStyle.fontSize}px`;
    updateCoverPreview();
  });
  document.getElementById('cov_letterSpacing')?.addEventListener('input', (e) => {
    coverGlobalStyle.letterSpacing = Number(e.target.value);
    document.getElementById('cov_letterSpacingVal').textContent = `${coverGlobalStyle.letterSpacing}px`;
    updateCoverPreview();
  });
  document.getElementById('cov_lineHeight')?.addEventListener('input', (e) => {
    coverGlobalStyle.lineHeight = Number(e.target.value);
    document.getElementById('cov_lineHeightVal').textContent = `${coverGlobalStyle.lineHeight.toFixed(2)}x`;
    updateCoverPreview();
  });
  document.getElementById('cov_strokeColor')?.addEventListener('input', (e) => {
    coverGlobalStyle.strokeColor = e.target.value;
    updateCoverPreview();
  });
  document.getElementById('cov_strokeWidth')?.addEventListener('input', (e) => {
    coverGlobalStyle.strokeWidth = Number(e.target.value);
    document.getElementById('cov_strokeWidthVal').textContent = `${coverGlobalStyle.strokeWidth}px`;
    updateCoverPreview();
  });

  document.getElementById('cov_boldBtn')?.addEventListener('click', (e) => {
    coverGlobalStyle.bold = !coverGlobalStyle.bold;
    e.currentTarget.classList.toggle('active', coverGlobalStyle.bold);
    updateCoverPreview();
  });
  document.getElementById('cov_italicBtn')?.addEventListener('click', (e) => {
    coverGlobalStyle.italic = !coverGlobalStyle.italic;
    e.currentTarget.classList.toggle('active', coverGlobalStyle.italic);
    updateCoverPreview();
  });
  document.getElementById('cov_underlineBtn')?.addEventListener('click', (e) => {
    coverGlobalStyle.underline = !coverGlobalStyle.underline;
    e.currentTarget.classList.toggle('active', coverGlobalStyle.underline);
    updateCoverPreview();
  });

  // Badge Color & Opacity controls
  document.getElementById('cov_badgeColor')?.addEventListener('input', (e) => {
    coverBadgeStyle.color = e.target.value;
    updateCoverPreview();
  });
  document.getElementById('cov_badgeTextColor')?.addEventListener('input', (e) => {
    coverBadgeStyle.textColor = e.target.value;
    updateCoverPreview();
  });
  document.getElementById('cov_badgeOpacity')?.addEventListener('input', (e) => {
    coverBadgeStyle.opacity = Number(e.target.value);
    document.getElementById('cov_badgeOpacityVal').textContent = `${coverBadgeStyle.opacity}%`;
    updateCoverPreview();
  });

  // Selection-Specific Formatting controls
  document.getElementById('cov_selColor')?.addEventListener('input', (e) => {
    upsertActiveCoverSpan({ color: e.target.value });
  });
  document.getElementById('cov_selBoldBtn')?.addEventListener('click', (e) => {
    const next = !e.currentTarget.classList.contains('active');
    e.currentTarget.classList.toggle('active', next);
    upsertActiveCoverSpan({ bold: next });
  });
  document.getElementById('cov_selItalicBtn')?.addEventListener('click', (e) => {
    const next = !e.currentTarget.classList.contains('active');
    e.currentTarget.classList.toggle('active', next);
    upsertActiveCoverSpan({ italic: next });
  });
  document.getElementById('cov_selUnderlineBtn')?.addEventListener('click', (e) => {
    const next = !e.currentTarget.classList.contains('active');
    e.currentTarget.classList.toggle('active', next);
    upsertActiveCoverSpan({ underline: next });
  });
  document.getElementById('cov_selSizeScale')?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('cov_selSizeScaleVal').textContent = `${val}%`;
    upsertActiveCoverSpan({ sizeScale: val });
  });
  document.getElementById('cov_selStrokeColor')?.addEventListener('input', (e) => {
    upsertActiveCoverSpan({ strokeColor: e.target.value });
  });
  document.getElementById('cov_selStrokeWidth')?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    document.getElementById('cov_selStrokeWidthVal').textContent = `${val}px`;
    upsertActiveCoverSpan({ strokeWidth: val });
  });

  document.getElementById('cov_clearSelSpanBtn')?.addEventListener('click', () => {
    if (!activeCoverSelection) return;
    coverHeadlineSpans = coverHeadlineSpans.filter(
      (sp) => !(sp.end > activeCoverSelection.start && sp.start < activeCoverSelection.end)
    );
    renderCoverWordChips();
    renderCoverSelectionPanel();
    updateCoverPreview();
    showToast('Estilo personalizado desta seleção removido.', 'ok');
  });

  document.getElementById('cov_clearAllSpansBtn')?.addEventListener('click', () => {
    coverHeadlineSpans = [];
    activeCoverSelection = null;
    renderCoverWordChips();
    renderCoverSelectionPanel();
    updateCoverPreview();
    showToast('Todos os destaques por palavra foram limpos.', 'ok');
  });
}

function getCoverOptions() {
  const seriesId = document.getElementById('f_seriesSelect').value;
  const serie = state.series.find((s) => s.id === seriesId);
  const creator = getActiveCreator();
  const defaultTpl = (state?.settings?.theme || 'light') === 'dark' ? 'apple_dark' : 'apple_light';

  return {
    headline: document.getElementById('cov_headline').value || document.getElementById('o_selectedHeadline').value || document.getElementById('o_title').value || 'HEADLINE VIRAL DO SEU REELS',
    seriesName: document.getElementById('cov_seriesLabel').value || serie?.name || 'SÉRIE',
    partNumber: Number(document.getElementById('f_partNumber').value) || 1,
    handle: creator?.handle || '@seuperfil',
    accentColor: creator?.brandColor || '#8B5CF6',
    templateId: document.getElementById('cov_template').value || defaultTpl,
    bgDataUrl: currentCoverBgDataUrl,
    showSafeZone: document.getElementById('cov_safeZoneToggle').checked,
    backgroundOnly: Boolean(document.getElementById('cov_backgroundOnlyToggle')?.checked),
    headlineStyle: {
      ...coverGlobalStyle,
      colorOverride: coverColorManuallyEdited
    },
    headlineSpans: coverHeadlineSpans.map((sp) => ({ ...sp })),
    badgeStyle: { ...coverBadgeStyle }
  };
}

async function updateCoverPreview() {
  const canvas = document.getElementById('coverCanvas');
  if (!canvas) return;
  await renderCoverCanvas(canvas, getCoverOptions());
}

async function saveCurrentEpisode({ silent = false } = {}) {
  const seriesId = document.getElementById('f_seriesSelect').value || '';
  const partInput = document.getElementById('f_partNumber');
  const partNumber = seriesId
    ? Math.max(1, Number(partInput.value) || 1)
    : (partInput.value.trim() ? Math.max(1, Number(partInput.value)) : null);
  partInput.value = partNumber || '';

  const { dataUrl: cleanCoverUrl } = await renderCleanCoverExport(getCoverOptions());

  // Only overwrite existing episode when seriesId matches and (for numbered series) partNumber matches
  const candidate = currentEditingEpisodeId ? state.episodes.find((e) => e.id === currentEditingEpisodeId) : null;
  const existing = (candidate && (candidate.seriesId || '') === seriesId && (!seriesId || Number(candidate.partNumber) === partNumber))
    ? candidate
    : null;

  const chips = Array.from(document.querySelectorAll('#headlinesChips .headline-chip')).map((c) => c.dataset.hl);
  const selectedHl = document.getElementById('o_selectedHeadline').value.trim();
  const headlines = chips.length ? chips : (selectedHl ? [selectedHl] : []);

  const payload = {
    id: existing ? existing.id : uid('ep'),
    creatorId: getActiveCreator().id,
    seriesId,
    modelId: document.getElementById('f_modelSelect').value,
    partNumber,
    title: document.getElementById('o_title').value.trim() || document.getElementById('f_topic').value.trim() || 'Roteiro sem título',
    onScreenText: document.getElementById('o_onScreenText').value.trim(),
    headlines,
    funnelStage: document.getElementById('f_funnelStage').value,
    viralGoal: document.getElementById('f_viralGoal').value,
    status: document.getElementById('o_status').value,
    sourceNews: getFactorySourceNews(),
    validation: {
      problem: document.getElementById('f_qProblem').value.trim(),
      learn: document.getElementById('f_qLearn').value.trim(),
      lifeChange: document.getElementById('f_qLifeChange').value.trim()
    },
    customInstructions: document.getElementById('f_customInstructions')?.value || '',
    script: document.getElementById('o_script').value,
    caption: document.getElementById('o_caption').value,
    editingPrompt: document.getElementById('o_editingPrompt').value,
    coverImagePrompt: document.getElementById('o_coverImagePrompt').value,
    coverBgDataUrl: currentCoverBgDataUrl,
    coverDataUrl: cleanCoverUrl,
    coverStyle: {
      templateId: document.getElementById('cov_template')?.value || 'apple_light',
      globalStyle: { ...coverGlobalStyle },
      badgeStyle: { ...coverBadgeStyle },
      headlineSpans: coverHeadlineSpans.map((sp) => ({ ...sp })),
      backgroundOnly: Boolean(document.getElementById('cov_backgroundOnlyToggle')?.checked),
      colorManuallyEdited: coverColorManuallyEdited
    },
    createdAt: existing ? existing.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (existing) {
    const idx = state.episodes.findIndex((e) => e.id === existing.id);
    state.episodes[idx] = payload;
  } else {
    state.episodes.push(payload);
    currentEditingEpisodeId = payload.id;
  }

  await persist();
  renderSeriesPartsStrip();
  renderSeriesFolders();
  renderUnfiledEpisodes();
  if (!silent) {
    showToast(
      seriesId
        ? `Parte ${partNumber} + Capa 9:16 salvas na Pasta da Série!`
        : 'Roteiro avulso + Capa 9:16 salvos na aba "Sem Pasta Definida"!',
      'ok'
    );
  }
  return payload;
}

function loadEpisodeIntoFactory(ep) {
  currentEditingEpisodeId = ep.id;
  currentCoverBgDataUrl = ep.coverBgDataUrl || '';
  document.getElementById('trendSeriesNotice')?.classList.add('hidden');

  const serie = ep.seriesId ? state.series.find((s) => s.id === ep.seriesId) : null;
  document.getElementById('f_seriesSelect').value = serie ? serie.id : '';
  document.getElementById('f_modelSelect').value = ep.modelId || serie?.modelId || 'codigo_viral';
  updateModelRuleHint();

  const partEl = document.getElementById('f_partNumber');
  partEl.value = ep.partNumber || (serie ? 1 : '');
  partEl.dataset.manual = ep.partNumber ? '1' : '';
  document.getElementById('f_topic').value = ep.title || '';
  document.getElementById('f_funnelStage').value = ep.funnelStage || 'topo';
  document.getElementById('f_viralGoal').value = ep.viralGoal || 'share';
  document.getElementById('f_qProblem').value = ep.validation?.problem || '';
  document.getElementById('f_qLearn').value = ep.validation?.learn || '';
  document.getElementById('f_qLifeChange').value = ep.validation?.lifeChange || '';
  const customEl = document.getElementById('f_customInstructions');
  if (customEl) customEl.value = ep.customInstructions || '';
  setFactorySourceNews(ep.sourceNews || null);

  document.getElementById('o_title').value = ep.title || '';
  document.getElementById('o_status').value = ep.status || 'roteiro';
  document.getElementById('o_onScreenText').value = ep.onScreenText || '';
  document.getElementById('o_script').value = ep.script || '';
  document.getElementById('o_caption').value = ep.caption || '';
  document.getElementById('o_editingPrompt').value = ep.editingPrompt || '';
  document.getElementById('o_coverImagePrompt').value = ep.coverImagePrompt || '';
  document.getElementById('coverAiBgDiagBox')?.classList.add('hidden');

  renderHeadlineChips(ep.headlines || []);
  const hl = (ep.headlines && ep.headlines[0]) || ep.title || '';
  document.getElementById('o_selectedHeadline').value = hl;
  document.getElementById('cov_headline').value = hl;
  document.getElementById('cov_seriesLabel').value = serie?.name || '';

  const defaultTpl = (state?.settings?.theme || 'light') === 'dark' ? 'apple_dark' : 'apple_light';
  const savedCoverStyle = ep.coverStyle;
  if (savedCoverStyle && savedCoverStyle.templateId) {
    const validTpl = COVER_TEMPLATES.some((t) => t.id === savedCoverStyle.templateId) ? savedCoverStyle.templateId : defaultTpl;
    document.getElementById('cov_template').value = validTpl;
    applyCoverTemplateDefaults(validTpl, { preserveSpans: false });
    if (savedCoverStyle.globalStyle) coverGlobalStyle = { ...coverGlobalStyle, ...savedCoverStyle.globalStyle };
    if (savedCoverStyle.badgeStyle) coverBadgeStyle = { ...coverBadgeStyle, ...savedCoverStyle.badgeStyle };
    coverHeadlineSpans = Array.isArray(savedCoverStyle.headlineSpans) ? savedCoverStyle.headlineSpans.map((sp) => ({ ...sp })) : [];
    coverColorManuallyEdited = Boolean(savedCoverStyle.colorManuallyEdited);
    const bgOnlyEl = document.getElementById('cov_backgroundOnlyToggle');
    if (bgOnlyEl) bgOnlyEl.checked = Boolean(savedCoverStyle.backgroundOnly);
    syncCoverControlsFromState();
  } else {
    const curTpl = document.getElementById('cov_template')?.value || defaultTpl;
    applyCoverTemplateDefaults(curTpl, { preserveSpans: false });
    const bgOnlyEl = document.getElementById('cov_backgroundOnlyToggle');
    if (bgOnlyEl) bgOnlyEl.checked = false;
  }
  activeCoverSelection = null;
  renderCoverWordChips();
  renderCoverSelectionPanel();

  renderSeriesPartsStrip();
  updateScriptTimerBadge();
  updateHeadlineHookScore();
  updateCaptionLinterUI();
  const clubInputEl = document.getElementById('club_scriptInput');
  if (clubInputEl) clubInputEl.value = ep.script || '';
  updateTeleprompterText(ep.script || '');
  document.getElementById('clubResultBox')?.classList.add('hidden');
  document.getElementById('clubDiffBox')?.classList.add('hidden');
  const sendClubBtn = document.getElementById('sendToClubBtn');
  if (sendClubBtn) sendClubBtn.textContent = '🔍 Ver Auditoria / Clube IA';
  updateCoverPreview();
}

function clearFactoryFields({ keepSeriesFree = false } = {}) {
  currentEditingEpisodeId = null;
  currentCoverBgDataUrl = '';
  setFactorySourceNews(null);
  const seriesSel = document.getElementById('f_seriesSelect');
  const partEl = document.getElementById('f_partNumber');
  const notice = document.getElementById('trendSeriesNotice');

  let serie = null;
  let nextPartLabel = '';

  if (keepSeriesFree) {
    seriesSel.value = '';
    partEl.value = '';
    partEl.dataset.manual = '';
    notice?.classList.remove('hidden');
  } else {
    notice?.classList.add('hidden');
    const seriesId = seriesSel.value;
    serie = seriesId ? state.series.find((s) => s.id === seriesId) : null;
    if (serie) {
      const eps = state.episodes.filter((ep) => ep.seriesId === seriesId);
      const maxPart = eps.reduce((m, e) => Math.max(m, Number(e.partNumber) || 0), 0);
      partEl.value = maxPart + 1;
      partEl.dataset.manual = '';
      nextPartLabel = `${serie.name} • Parte ${maxPart + 1}`;
    } else {
      partEl.value = '';
      partEl.dataset.manual = '';
    }
  }

  if (keepSeriesFree || !serie) {
    const modelSel = document.getElementById('f_modelSelect');
    if (modelSel && Array.from(modelSel.options).some((o) => o.value === 'livre_ia')) {
      modelSel.value = 'livre_ia';
      updateModelRuleHint();
    }
  }

  document.getElementById('f_topic').value = '';
  document.getElementById('f_qProblem').value = '';
  document.getElementById('f_qLearn').value = '';
  document.getElementById('f_qLifeChange').value = '';
  const customEl = document.getElementById('f_customInstructions');
  if (customEl) customEl.value = '';
  document.getElementById('o_title').value = '';
  document.getElementById('o_status').value = 'roteiro';
  document.getElementById('o_onScreenText').value = nextPartLabel;
  document.getElementById('o_script').value = '';
  document.getElementById('o_caption').value = '';
  document.getElementById('o_editingPrompt').value = '';
  document.getElementById('o_coverImagePrompt').value = '';
  document.getElementById('coverAiBgDiagBox')?.classList.add('hidden');
  document.getElementById('headlinesChips').innerHTML = '';
  document.getElementById('o_selectedHeadline').value = '';
  document.getElementById('cov_headline').value = '';
  document.getElementById('cov_seriesLabel').value = serie?.name || '';
  const bgOnlyEl = document.getElementById('cov_backgroundOnlyToggle');
  if (bgOnlyEl) bgOnlyEl.checked = false;
  coverHeadlineSpans = [];
  activeCoverSelection = null;
  renderCoverWordChips();
  renderCoverSelectionPanel();
  renderSeriesPartsStrip();
  updateScriptTimerBadge();
  updateHeadlineHookScore();
  updateCaptionLinterUI();
  const clubInputEl = document.getElementById('club_scriptInput');
  if (clubInputEl) clubInputEl.value = '';
  updateTeleprompterText('');
  document.getElementById('clubResultBox')?.classList.add('hidden');
  document.getElementById('clubDiffBox')?.classList.add('hidden');
  const sendClubBtn = document.getElementById('sendToClubBtn');
  if (sendClubBtn) sendClubBtn.textContent = '🔍 Ver Auditoria / Clube IA';
  updateCoverPreview();
}

// ============================================================================
// TAB 4: CLUBE DE ANÁLISE IA & TELEPROMPTER
// ============================================================================

function computeScriptMetrics(text) {
  const words = String(text || '').replace(/\[.*?\]/g, '').trim().split(/\s+/).filter(Boolean).length;
  return { words, secs: Math.round(words / 2.3) };
}

function buildWordDiffHtml(beforeText, afterText) {
  const splitTokens = (s, byLine = false) =>
    byLine
      ? String(s || '').split(/(\n+)/).filter(Boolean)
      : String(s || '').split(/(\s+)/).filter(Boolean);

  let a = splitTokens(beforeText, false);
  let b = splitTokens(afterText, false);
  if (a.length * b.length > 250000) {
    a = splitTokens(beforeText, true);
    b = splitTokens(afterText, true);
  }

  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  let beforeHtml = '';
  let afterHtml = '';
  let i = 0;
  let j = 0;

  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      const safe = escapeHtml(a[i]);
      beforeHtml += safe;
      afterHtml += safe;
      i++;
      j++;
    } else if (j < n && (i === m || dp[i][j + 1] >= dp[i + 1][j])) {
      const tok = b[j++];
      afterHtml += /^\s+$/.test(tok) ? escapeHtml(tok) : `<ins class="diff-add">${escapeHtml(tok)}</ins>`;
    } else {
      const tok = a[i++];
      beforeHtml += /^\s+$/.test(tok) ? escapeHtml(tok) : `<del class="diff-del">${escapeHtml(tok)}</del>`;
    }
  }

  return { beforeHtml, afterHtml };
}

function renderClubComparison(originalScript, improvedScript) {
  const { beforeHtml, afterHtml } = buildWordDiffHtml(originalScript, improvedScript);
  const bStats = computeScriptMetrics(originalScript);
  const aStats = computeScriptMetrics(improvedScript);

  document.getElementById('clubBeforeView').innerHTML = beforeHtml || '<span class="muted-xs">(vazio)</span>';
  document.getElementById('clubAfterView').innerHTML = afterHtml || '<span class="muted-xs">(vazio)</span>';
  document.getElementById('clubBeforeStats').textContent = `${bStats.words} pal. • ~${bStats.secs}s`;
  document.getElementById('clubAfterStats').textContent = `${aStats.words} pal. • ~${aStats.secs}s`;
  document.getElementById('clubAfterTextarea').value = improvedScript;
}

function wireClubAndTeleprompter() {
  document.getElementById('loadLastEpisodeClubBtn').addEventListener('click', () => {
    const script = document.getElementById('o_script').value;
    document.getElementById('club_scriptInput').value = script;
    updateTeleprompterText(script);
    showToast('Roteiro puxado da Fábrica!', 'ok');
  });

  document.getElementById('club_scriptInput').addEventListener('input', (e) => {
    updateTeleprompterText(e.target.value);
  });

  document.getElementById('runClubAnalysisBtn').addEventListener('click', async () => {
    const script = document.getElementById('club_scriptInput').value.trim();
    if (!script) {
      showToast('Cole um roteiro primeiro para analisar.', 'err');
      return;
    }
    const btn = document.getElementById('runClubAnalysisBtn');

    try {
      const res = await runWithStatusTicker(btn, 'Analisando no Clube...', (onStatus) =>
        analyzeScript({
          script,
          creator: getActiveCreator(),
          modelId: document.getElementById('f_modelSelect').value,
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );

      document.getElementById('clubResultBox').classList.remove('hidden');
      document.getElementById('clubDiffBox').classList.remove('hidden');
      document.getElementById('clubScoreValue').textContent = `${res.score}%`;
      const sendClubBtn = document.getElementById('sendToClubBtn');
      if (sendClubBtn) sendClubBtn.textContent = `🔍 Clube IA (${res.score}%)`;
      const badge = document.getElementById('clubScoreBadge');
      badge.textContent = res.score >= 85 ? '✅ Padrão Clube IA 85%+ — Pode Gravar!' : res.score >= 70 ? '⚠️ Entre 70% e 84% — Vale lapidar antes de gravar' : '❌ Abaixo de 70% — Ajuste antes de gravar';
      document.getElementById('clubVerdict').textContent = `${res.verdict} (${res.generatedBy})`;

      document.getElementById('clubKeepList').innerHTML = (res.keep || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('');
      document.getElementById('clubAdjustList').innerHTML = (res.adjust || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('');
      document.getElementById('clubBlockerList').innerHTML = (res.blockers || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('');

      lastAnalysisOriginalScript = script;
      lastAnalysisImprovedScript = res.improvedScript || script;

      // Reset editor toggle to diff preview and populate side-by-side comparison
      document.getElementById('clubAfterView').classList.remove('hidden');
      document.getElementById('clubAfterTextarea').classList.add('hidden');
      document.getElementById('toggleEditAfterBtn').textContent = '✏️ Editar texto final';
      renderClubComparison(lastAnalysisOriginalScript, lastAnalysisImprovedScript);
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  document.getElementById('toggleEditAfterBtn').addEventListener('click', () => {
    const viewEl = document.getElementById('clubAfterView');
    const taEl = document.getElementById('clubAfterTextarea');
    const toggleBtn = document.getElementById('toggleEditAfterBtn');
    const editing = !taEl.classList.contains('hidden');
    if (editing) {
      lastAnalysisImprovedScript = taEl.value;
      renderClubComparison(lastAnalysisOriginalScript, lastAnalysisImprovedScript);
      taEl.classList.add('hidden');
      viewEl.classList.remove('hidden');
      toggleBtn.textContent = '✏️ Editar texto final';
    } else {
      taEl.value = lastAnalysisImprovedScript;
      viewEl.classList.add('hidden');
      taEl.classList.remove('hidden');
      toggleBtn.textContent = '👁️ Ver marcações';
      taEl.focus();
    }
  });

  document.getElementById('clubAfterTextarea').addEventListener('input', (e) => {
    lastAnalysisImprovedScript = e.target.value;
    const stats = computeScriptMetrics(lastAnalysisImprovedScript);
    document.getElementById('clubAfterStats').textContent = `${stats.words} pal. • ~${stats.secs}s`;
  });

  document.getElementById('applyClubFixBtn').addEventListener('click', async () => {
    const taEl = document.getElementById('clubAfterTextarea');
    const approvedText = (!taEl.classList.contains('hidden') ? taEl.value : lastAnalysisImprovedScript) || '';
    if (!approvedText.trim()) return;
    lastAnalysisImprovedScript = approvedText;
    document.getElementById('club_scriptInput').value = approvedText;
    document.getElementById('o_script').value = approvedText;
    updateScriptTimerBadge();
    updateTeleprompterText(approvedText);

    if (currentEditingEpisodeId) {
      const ep = state.episodes.find((item) => item.id === currentEditingEpisodeId);
      if (ep) {
        ep.script = approvedText;
        ep.updatedAt = new Date().toISOString();
        await persist();
        renderSeriesFolders();
      }
    }
    showToast('Versão otimizada aprovada e aplicada na Fábrica e Teleprompter!', 'ok');
  });

  document.getElementById('discardClubFixBtn').addEventListener('click', () => {
    document.getElementById('clubDiffBox').classList.add('hidden');
    showToast('Alterações descartadas — roteiro original mantido.', 'ok');
  });

  // Teleprompter controls
  const tpViewport = document.getElementById('tpViewport');
  const tpContent = document.getElementById('tpContent');
  const tpSpeed = document.getElementById('tpSpeed');
  const tpFontSize = document.getElementById('tpFontSize');

  tpSpeed.addEventListener('input', () => {
    document.getElementById('tpSpeedVal').textContent = tpSpeed.value;
  });

  tpFontSize.addEventListener('input', () => {
    document.getElementById('tpSizeVal').textContent = tpFontSize.value;
    tpContent.style.fontSize = `${tpFontSize.value}px`;
  });

  document.getElementById('tpMirror').addEventListener('change', (e) => {
    tpContent.classList.toggle('mirrored', e.target.checked);
  });

  document.getElementById('tpPlayBtn').addEventListener('click', () => {
    if (tpInterval) {
      stopInlineTp();
    } else {
      document.getElementById('tpPlayBtn').textContent = '⏸ Pausar';
      tpInterval = setInterval(() => {
        tpViewport.scrollTop += Number(tpSpeed.value) * 0.7;
      }, 30);
    }
  });

  document.getElementById('tpResetBtn').addEventListener('click', () => {
    stopInlineTp();
    tpViewport.scrollTop = 0;
  });

  // Fullscreen teleprompter
  const fsModal = document.getElementById('tpFullscreenModal');
  const fsViewport = document.getElementById('tpFsViewport');
  const fsSpeed = document.getElementById('tpFsSpeed');

  document.getElementById('tpFullscreenBtn').addEventListener('click', () => {
    stopInlineTp();
    document.getElementById('tpFsContent').textContent = tpContent.textContent;
    fsSpeed.value = tpSpeed.value;
    fsViewport.scrollTop = 0;
    fsModal.classList.remove('hidden');
  });

  document.getElementById('tpFsPlayBtn').addEventListener('click', () => {
    if (tpFsInterval) {
      clearInterval(tpFsInterval);
      tpFsInterval = null;
      document.getElementById('tpFsPlayBtn').textContent = '▶ Play';
    } else {
      document.getElementById('tpFsPlayBtn').textContent = '⏸ Pausar';
      tpFsInterval = setInterval(() => {
        fsViewport.scrollTop += Number(fsSpeed.value) * 0.8;
      }, 30);
    }
  });

  document.getElementById('tpFsResetBtn').addEventListener('click', () => {
    fsViewport.scrollTop = 0;
  });

  document.getElementById('closeTpFsBtn').addEventListener('click', () => {
    clearInterval(tpFsInterval);
    tpFsInterval = null;
    fsModal.classList.add('hidden');
  });
}

function stopInlineTp() {
  if (tpInterval) {
    clearInterval(tpInterval);
    tpInterval = null;
  }
  document.getElementById('tpPlayBtn').textContent = '▶ Iniciar Rolagem';
}

function updateTeleprompterText(raw) {
  const clean = stripScriptForTeleprompter(raw) || 'Carregue ou escreva um roteiro para gravar no Teleprompter.';
  document.getElementById('tpContent').textContent = clean;
  document.getElementById('tpFsContent').textContent = clean;
}

// ============================================================================
// TAB 5: PASTAS DE SÉRIES & CATÁLOGO 33 PROFISSÕES
// ============================================================================

function wireLibraryTab() {
  document.getElementById('catalogSearchInput').addEventListener('input', renderCatalog);
  document.getElementById('catalogCategoryFilter').addEventListener('change', renderCatalog);
}

function renderEpisodeCardHtml(ep, seriesList) {
  const isEpExpanded = expandedEpisodeIds.has(ep.id);
  const isMoveOpen = openMoveEpisodeIds.has(ep.id);
  const partLabel = ep.partNumber ? `Parte ${ep.partNumber}` : 'Avulso';
  const thumbBadge = ep.partNumber ? `P.${ep.partNumber}` : 'Avulso';
  const newsLinkHtml = ep.sourceNews?.url
    ? ` • <a href="${escapeHtml(ep.sourceNews.url)}" target="_blank" rel="noopener noreferrer">📰 Notícia fonte ↗</a>`
    : '';

  return `
    <div class="episode-item-wrap" data-ep-id="${ep.id}">
      <div class="episode-row">
        <div class="inline-controls" style="gap:12px;">
          ${ep.coverDataUrl ? `<img class="ep-thumb" src="${ep.coverDataUrl}" alt="Capa" />` : `<div class="ep-thumb" style="display:grid;place-items:center;font-size:11px;color:var(--text-muted);">${thumbBadge}</div>`}
          <div>
            <strong>${partLabel}: ${escapeHtml(ep.title)}</strong>
            <div class="muted-xs mt-6">Status: <strong>${escapeHtml(ep.status || 'roteiro')}</strong> • ${ep.script ? 'Roteiro pronto' : 'Ideia aguardando geração'}${newsLinkHtml}</div>
          </div>
        </div>
        <div class="inline-controls">
          <button type="button" class="btn btn-secondary btn-sm toggle-ep-preview-btn" data-id="${ep.id}" aria-expanded="${isEpExpanded}">${isEpExpanded ? '▴ Ocultar Roteiro' : '👁️ Ver Roteiro'}</button>
          ${ep.script ? `<button type="button" class="btn btn-secondary btn-sm copy-ep-script-btn" data-id="${ep.id}">📋 Copiar</button>` : ''}
          <button type="button" class="btn btn-secondary btn-sm toggle-ep-move-btn" data-id="${ep.id}">📁 Mover / Parte</button>
          <button type="button" class="btn btn-primary btn-sm open-ep-btn" data-id="${ep.id}">✏️ Editar na Fábrica</button>
          <button type="button" class="btn btn-danger-outline btn-sm del-ep-btn" data-id="${ep.id}">✕</button>
        </div>
      </div>
      ${isMoveOpen ? `
        <div class="episode-move-box" data-ep-id="${ep.id}">
          <span class="muted-xs" style="font-weight:700;">Mover para:</span>
          <select class="input input-compact move-ep-series-select" data-id="${ep.id}">
            <option value="" ${!ep.seriesId ? 'selected' : ''}>Sem pasta definida (Avulso)</option>
            ${seriesList.map((sr) => `<option value="${sr.id}" ${sr.id === ep.seriesId ? 'selected' : ''}>${escapeHtml(sr.name)}</option>`).join('')}
          </select>
          <input type="number" min="1" class="input input-compact move-ep-part-input" data-id="${ep.id}" value="${ep.partNumber || ''}" placeholder="Parte #" title="Número da parte (opcional se avulso)" />
          <button type="button" class="btn btn-primary btn-xs confirm-move-ep-btn" data-id="${ep.id}">✓ Salvar Posição</button>
          <button type="button" class="btn btn-secondary btn-xs cancel-move-ep-btn" data-id="${ep.id}">Cancelar</button>
        </div>
      ` : ''}
      ${isEpExpanded ? `
        <div class="episode-preview-box">
          ${ep.onScreenText ? `<div class="ep-preview-onscreen"><strong>Texto na tela:</strong> ${escapeHtml(ep.onScreenText)}</div>` : ''}
          ${ep.sourceNews?.url ? `<div class="ep-preview-onscreen"><strong>📰 Referência:</strong> ${escapeHtml(ep.sourceNews.title || ep.sourceNews.url)} — <a href="${escapeHtml(ep.sourceNews.url)}" target="_blank" rel="noopener noreferrer">Abrir matéria ↗</a></div>` : ''}
          ${ep.script ? `<pre class="ep-preview-script">${escapeHtml(ep.script)}</pre>` : `<p class="muted-sm">Esta parte ainda é apenas uma ideia salva. Clique em <em>Editar na Fábrica</em> para gerar o roteiro completo.</p>`}
          <div class="ep-preview-actions">
            ${ep.script ? `<button type="button" class="btn btn-secondary btn-xs copy-ep-script-btn" data-id="${ep.id}">📋 Copiar Roteiro</button>` : ''}
            ${ep.caption ? `<button type="button" class="btn btn-secondary btn-xs copy-ep-caption-btn" data-id="${ep.id}">📋 Copiar Legenda</button>` : ''}
            ${(ep.script || ep.caption || ep.onScreenText) ? `<button type="button" class="btn btn-secondary btn-xs copy-ep-all-btn" data-id="${ep.id}">📋 Copiar Pacote Completo</button>` : ''}
            <button type="button" class="btn btn-primary btn-xs open-ep-btn" data-id="${ep.id}">✏️ Abrir na Fábrica</button>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function bindEpisodeCardEvents(container, seriesList) {
  container.querySelectorAll('.toggle-ep-preview-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const epId = btn.dataset.id;
      if (expandedEpisodeIds.has(epId)) {
        expandedEpisodeIds.delete(epId);
      } else {
        expandedEpisodeIds.add(epId);
      }
      renderSeriesFolders();
      renderUnfiledEpisodes();
    });
  });

  container.querySelectorAll('.toggle-ep-move-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const epId = btn.dataset.id;
      if (openMoveEpisodeIds.has(epId)) {
        openMoveEpisodeIds.delete(epId);
      } else {
        openMoveEpisodeIds.add(epId);
      }
      renderSeriesFolders();
      renderUnfiledEpisodes();
    });
  });

  container.querySelectorAll('.cancel-move-ep-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      openMoveEpisodeIds.delete(btn.dataset.id);
      renderSeriesFolders();
      renderUnfiledEpisodes();
    });
  });

  container.querySelectorAll('.move-ep-series-select').forEach((sel) => {
    sel.addEventListener('change', () => {
      const box = sel.closest('.episode-move-box');
      const partInput = box?.querySelector('.move-ep-part-input');
      if (!partInput) return;
      const targetSeriesId = sel.value;
      if (!targetSeriesId) {
        partInput.value = '';
        return;
      }
      const epsInTarget = state.episodes.filter((e) => e.seriesId === targetSeriesId && e.id !== sel.dataset.id);
      const nextPart = epsInTarget.reduce((m, e) => Math.max(m, Number(e.partNumber) || 0), 0) + 1;
      partInput.value = nextPart;
    });
  });

  container.querySelectorAll('.confirm-move-ep-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const epId = btn.dataset.id;
      const ep = state.episodes.find((e) => e.id === epId);
      const box = btn.closest('.episode-move-box');
      if (!ep || !box) return;

      const targetSeriesId = box.querySelector('.move-ep-series-select')?.value || '';
      const rawPart = box.querySelector('.move-ep-part-input')?.value.trim() || '';
      const nextPart = targetSeriesId
        ? Math.max(1, Number(rawPart) || 1)
        : (rawPart ? Math.max(1, Number(rawPart)) : null);

      ep.seriesId = targetSeriesId;
      ep.partNumber = nextPart;
      ep.updatedAt = new Date().toISOString();
      openMoveEpisodeIds.delete(epId);
      if (targetSeriesId) expandedSeriesIds.add(targetSeriesId);

      if (currentEditingEpisodeId === epId) {
        document.getElementById('f_seriesSelect').value = targetSeriesId;
        document.getElementById('f_partNumber').value = nextPart || '';
        const targetSerie = seriesList.find((s) => s.id === targetSeriesId);
        document.getElementById('cov_seriesLabel').value = targetSerie?.name || '';
        updateCoverPreview();
      }

      await persist();
      renderFactorySeriesSelect();
      renderSeriesPartsStrip();
      renderSeriesFolders();
      renderUnfiledEpisodes();

      const targetSerie = seriesList.find((s) => s.id === targetSeriesId);
      showToast(
        targetSerie
          ? `Movido para "${targetSerie.name}" (Parte ${nextPart})!`
          : 'Movido para "Sem Pasta Definida"!',
        'ok'
      );
    });
  });

  container.querySelectorAll('.copy-ep-script-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ep = state.episodes.find((e) => e.id === btn.dataset.id);
      if (!ep?.script) {
        showToast('Este episódio ainda não possui roteiro gerado.', 'err');
        return;
      }
      await copyText(ep.script);
    });
  });

  container.querySelectorAll('.copy-ep-caption-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ep = state.episodes.find((e) => e.id === btn.dataset.id);
      if (ep?.caption) await copyText(ep.caption);
    });
  });

  container.querySelectorAll('.copy-ep-all-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ep = state.episodes.find((e) => e.id === btn.dataset.id);
      if (!ep) return;
      const parts = [
        `${ep.partNumber ? `PARTE ${ep.partNumber}` : 'ROTEIRO AVULSO'}: ${ep.title || ''}`,
        ep.onScreenText ? `\nTEXTO NA TELA:\n${ep.onScreenText}` : '',
        ep.script ? `\nROTEIRO:\n${ep.script}` : '',
        ep.caption ? `\nLEGENDA:\n${ep.caption}` : ''
      ].filter(Boolean).join('\n');
      await copyText(parts);
    });
  });

  container.querySelectorAll('.open-ep-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ep = state.episodes.find((e) => e.id === btn.dataset.id);
      if (ep) {
        loadEpisodeIntoFactory(ep);
        switchTab('tab-factory', 'out-script');
      }
    });
  });

  container.querySelectorAll('.del-ep-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      expandedEpisodeIds.delete(id);
      openMoveEpisodeIds.delete(id);
      state.episodes = state.episodes.filter((e) => e.id !== id);
      await persist();
      renderSeriesPartsStrip();
      renderSeriesFolders();
      renderUnfiledEpisodes();
      showToast('Episódio removido.', 'ok');
    });
  });
}

function renderUnfiledEpisodes() {
  const listEl = document.getElementById('unfiledEpisodesList');
  const badgeEl = document.getElementById('unfiledCountBadge');
  const series = getCreatorSeries();
  const validSeriesIds = new Set(series.map((s) => s.id));
  const unfiled = getCreatorEpisodes().filter((e) => !e.seriesId || !validSeriesIds.has(e.seriesId));

  if (badgeEl) {
    badgeEl.textContent = String(unfiled.length);
  }
  if (!listEl) return;

  if (!unfiled.length) {
    listEl.innerHTML = `
      <div class="card">
        <h3>Nenhum roteiro sem pasta definida</h3>
        <p class="muted-sm mt-6">Na <strong>Fábrica de Roteiros</strong>, você pode deixar a <em>Pasta da Série</em> em branco para gerar roteiros avulsos rapidamente — eles aparecerão aqui para você revisar, copiar ou mover para qualquer pasta depois.</p>
      </div>`;
    return;
  }

  listEl.innerHTML = `
    <div class="card">
      <div class="card-row mb-12">
        <div>
          <h3>📝 Roteiros Avulsos (${unfiled.length})</h3>
          <p class="muted-sm">Expanda quantos quiser para ler/copiar ou use <strong>Mover / Parte</strong> para organizar numa pasta de série.</p>
        </div>
        <button type="button" id="toggleAllUnfiledBtn" class="btn btn-secondary btn-sm">
          👁️ ${unfiled.every((ep) => expandedEpisodeIds.has(ep.id)) ? 'Recolher Todos' : 'Expandir Todos'}
        </button>
      </div>
      ${unfiled.map((ep) => renderEpisodeCardHtml(ep, series)).join('')}
    </div>
  `;

  document.getElementById('toggleAllUnfiledBtn')?.addEventListener('click', () => {
    const allOpen = unfiled.every((ep) => expandedEpisodeIds.has(ep.id));
    unfiled.forEach((ep) => {
      if (allOpen) expandedEpisodeIds.delete(ep.id);
      else expandedEpisodeIds.add(ep.id);
    });
    renderUnfiledEpisodes();
  });

  bindEpisodeCardEvents(listEl, series);
}

function renderSeriesFolders() {
  const grid = document.getElementById('seriesFoldersGrid');
  const series = getCreatorSeries();

  if (!series.length) {
    grid.innerHTML = `<div class="card"><h3>Nenhuma pasta de série ainda</h3><p class="muted-sm mt-6">Crie uma série na Fábrica de Roteiros ou importe uma profissão no DNA do Criador.</p></div>`;
    return;
  }

  grid.innerHTML = series.map((s) => {
    const eps = state.episodes
      .filter((e) => e.seriesId === s.id)
      .sort((a, b) => (Number(a.partNumber) || 0) - (Number(b.partNumber) || 0));
    const model = SERIES_MODELS.find((m) => m.id === s.modelId);
    const pct = Math.min(100, Math.round((eps.length / 15) * 100));
    const isExpanded = expandedSeriesIds.has(s.id);
    const nextPart = eps.reduce((m, e) => Math.max(m, Number(e.partNumber) || 0), 0) + 1;

    return `
      <div class="card series-card ${isExpanded ? 'expanded' : ''}" style="border-top-color:${escapeHtml(s.color || '#8B5CF6')}" data-series-id="${s.id}">
        <div class="series-card-header" role="button" tabindex="0" aria-expanded="${isExpanded}">
          <div class="label-between">
            <span class="badge-pill">${escapeHtml(model?.code || 'Série')}</span>
            <span class="muted-xs">${eps.length} / 15 partes</span>
          </div>
          <h3 class="mt-8">${isExpanded ? '📂' : '📁'} ${escapeHtml(s.name)}</h3>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
          <div class="label-between" style="margin-bottom:0;">
            <span class="muted-xs">${eps.length >= 15 ? '🏆 Meta de 15 partes atingida!' : `Faltam ${15 - eps.length} partes p/ maturidade`}</span>
            <span class="series-toggle-hint">${isExpanded ? '▴ Minimizar' : '▾ Abrir pasta'}</span>
          </div>
        </div>

        ${isExpanded ? `
          <div class="series-inline-body">
            <div class="card-row mb-12">
              <div class="muted-sm"><strong>${eps.length}</strong> episódio(s) nesta pasta</div>
              <div class="inline-controls">
                ${eps.length ? `<button type="button" class="btn btn-secondary btn-sm toggle-all-eps-btn" data-id="${s.id}">👁️ ${eps.every((ep) => expandedEpisodeIds.has(ep.id)) ? 'Recolher Partes' : 'Expandir Partes'}</button>` : ''}
                <button type="button" class="btn btn-gradient btn-sm create-next-part-btn" data-id="${s.id}" data-next="${nextPart}" data-model="${escapeHtml(s.modelId || 'serie_01')}">➕ Criar Parte ${nextPart}</button>
                <button type="button" class="btn btn-danger-outline btn-sm delete-series-btn" data-id="${s.id}" data-name="${escapeHtml(s.name)}">🗑️ Excluir Pasta</button>
              </div>
            </div>

            ${eps.length ? eps.map((ep) => renderEpisodeCardHtml(ep, series)).join('') : `<p class="muted-sm">Nenhum episódio nesta pasta ainda.</p>`}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  grid.querySelectorAll('.series-card-header').forEach((hdr) => {
    const toggle = () => {
      const card = hdr.closest('.series-card');
      const sId = card?.dataset.seriesId;
      if (!sId) return;
      if (expandedSeriesIds.has(sId)) {
        expandedSeriesIds.delete(sId);
      } else {
        expandedSeriesIds.add(sId);
      }
      renderSeriesFolders();
    };
    hdr.addEventListener('click', toggle);
    hdr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    });
  });

  grid.querySelectorAll('.toggle-all-eps-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sId = btn.dataset.id;
      const eps = state.episodes.filter((e) => e.seriesId === sId);
      const allOpen = eps.length > 0 && eps.every((e) => expandedEpisodeIds.has(e.id));
      eps.forEach((e) => {
        if (allOpen) expandedEpisodeIds.delete(e.id);
        else expandedEpisodeIds.add(e.id);
      });
      renderSeriesFolders();
    });
  });

  grid.querySelectorAll('.create-next-part-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('f_seriesSelect').value = btn.dataset.id;
      document.getElementById('f_modelSelect').value = btn.dataset.model;
      clearFactoryFields();
      document.getElementById('f_partNumber').value = btn.dataset.next;
      updateModelRuleHint();
      switchTab('tab-factory', 'out-script');
    });
  });

  grid.querySelectorAll('.delete-series-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const sId = btn.dataset.id;
      if (!confirm(`Excluir a pasta "${btn.dataset.name}" e todos os seus episódios?`)) return;
      expandedSeriesIds.delete(sId);
      state.episodes.filter((e) => e.seriesId === sId).forEach((e) => {
        expandedEpisodeIds.delete(e.id);
        openMoveEpisodeIds.delete(e.id);
      });
      state.series = state.series.filter((s) => s.id !== sId);
      state.episodes = state.episodes.filter((e) => e.seriesId !== sId);
      await persist();
      renderFactorySeriesSelect();
      renderSeriesPartsStrip();
      renderSeriesFolders();
      renderUnfiledEpisodes();
      showToast('Pasta excluída.', 'ok');
    });
  });

  bindEpisodeCardEvents(grid, series);
}

function renderCatalog() {
  const q = (document.getElementById('catalogSearchInput').value || '').toLowerCase();
  const cat = document.getElementById('catalogCategoryFilter').value;
  const grid = document.getElementById('catalogGrid');

  const filtered = PROFESSIONS.filter((p) => {
    if (cat && p.category !== cat) return false;
    if (!q) return true;
    const blob = `${p.name} ${p.subtitle} ${p.series.map((s) => s.title + ' ' + s.parts.join(' ')).join(' ')}`.toLowerCase();
    return blob.includes(q);
  });

  grid.innerHTML = filtered.map((p) => `
    <div class="card">
      <div class="label-between">
        <span class="badge-pill">${escapeHtml(p.category)}</span>
        <button class="btn btn-secondary btn-sm import-prof-btn" data-prof="${p.id}">➕ Importar 5 Séries</button>
      </div>
      <h3 class="mt-8">${escapeHtml(p.name)}</h3>
      <p class="muted-sm mb-12">${escapeHtml(p.subtitle)}</p>
      ${p.series.map((s) => `
        <details class="faq-item">
          <summary>${escapeHtml(s.title)}</summary>
          <div class="faq-body">
            <ul>
              ${s.parts.map((pt, i) => `
                <li style="margin-bottom:6px;">
                  <strong>Parte ${i + 1}:</strong> ${escapeHtml(pt)}
                  <button class="btn btn-secondary btn-sm use-cat-part" style="margin-left:6px;padding:2px 8px;font-size:11px;"
                    data-topic="${escapeHtml(pt)}" data-model="${s.modelId}" data-part="${i + 1}">Usar</button>
                </li>`).join('')}
            </ul>
          </div>
        </details>
      `).join('')}
    </div>
  `).join('');

  grid.querySelectorAll('.import-prof-btn').forEach((btn) => {
    btn.addEventListener('click', () => importProfessionForActiveCreator(btn.dataset.prof));
  });

  grid.querySelectorAll('.use-cat-part').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearFactoryFields();
      const bestModelId = detectBestSeriesModelId({
        title: btn.dataset.topic || '',
        suggestedModelId: btn.dataset.model || ''
      });
      document.getElementById('f_modelSelect').value = bestModelId;
      document.getElementById('f_partNumber').value = btn.dataset.part;
      document.getElementById('f_topic').value = btn.dataset.topic;
      updateModelRuleHint();
      switchTab('tab-factory', 'out-script');
      showToast('Ideia enviada para a Fábrica!', 'ok');
    });
  });
}

// ============================================================================
// TAB 6: PLANEJADOR SEMANAL & GUIA DESTRAVA (EXTRA 1)
// ============================================================================

const DAYS = [
  { key: 'seg', label: 'Segunda-feira' },
  { key: 'ter', label: 'Terça-feira' },
  { key: 'qua', label: 'Quarta-feira' },
  { key: 'qui', label: 'Quinta-feira' },
  { key: 'sex', label: 'Sexta-feira' },
  { key: 'sab', label: 'Sábado' },
  { key: 'dom', label: 'Domingo' }
];

function wirePlannerTab() {
  document.getElementById('saveScheduleBtn').addEventListener('click', async () => {
    const cId = getActiveCreator().id;
    const sched = {};
    DAYS.forEach((d) => {
      sched[d.key] = {
        seriesId: document.getElementById(`sch_ser_${d.key}`).value,
        timeSlot: document.getElementById(`sch_time_${d.key}`).value,
        note: document.getElementById(`sch_note_${d.key}`).value
      };
    });
    state.schedule[cId] = sched;
    await persist();
    showToast('Grade semanal de séries salva!', 'ok');
  });
}

function renderWeeklyGrid() {
  const cId = getActiveCreator()?.id;
  const sched = state.schedule?.[cId] || {};
  const series = getCreatorSeries();
  const grid = document.getElementById('weeklyGrid');

  grid.innerHTML = DAYS.map((d) => {
    const item = sched[d.key] || { seriesId: '', timeSlot: '18h00 – 19h30', note: '' };
    return `
      <div class="day-card">
        <h4>${d.label}</h4>
        <div class="form-group">
          <label>Série do Dia</label>
          <select id="sch_ser_${d.key}" class="input">
            <option value="">Pausa / Livre</option>
            ${series.map((s) => `<option value="${s.id}" ${s.id === item.seriesId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label>Horário Ideal</label>
          <select id="sch_time_${d.key}" class="input">
            ${VIRAL_CODE.bestHours.map((h) => `<option value="${h}" ${h === item.timeSlot ? 'selected' : ''}>${h}</option>`).join('')}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label>Foco / Observação</label>
          <input type="text" id="sch_note_${d.key}" class="input" value="${escapeHtml(item.note)}" placeholder="Ex: Postar Parte X..." />
        </div>
      </div>
    `;
  }).join('');
}

function renderFaqAccordion() {
  const box = document.getElementById('faqAccordion');
  box.innerHTML = EXTRA_1_FAQ.map((item) => `
    <details class="faq-item">
      <summary>${item.num}. ${escapeHtml(item.question)}</summary>
      <div class="faq-body">
        <p><strong>Por que acontece:</strong> ${escapeHtml(item.why)}</p>
        <ul>
          ${item.actions.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}
        </ul>
        <div class="rule-hint" style="margin-bottom:0;">💡 <strong>Lembrete:</strong> ${escapeHtml(item.reminder)}</div>
      </div>
    </details>
  `).join('');
}

// ============================================================================
// REELS LAB 2.0: IG-AGENT SUITE & INTELIGÊNCIA PT-BR (VERSÃO B)
// ============================================================================

function renderClubAuditSummary(clubAudit, generatedBy = '') {
  const resultBox = document.getElementById('clubResultBox');
  const diffBox = document.getElementById('clubDiffBox');
  const sendClubBtn = document.getElementById('sendToClubBtn');
  if (!resultBox) return;

  if (!clubAudit || typeof clubAudit.score !== 'number') {
    resultBox.classList.add('hidden');
    diffBox?.classList.add('hidden');
    if (sendClubBtn) sendClubBtn.textContent = '🔍 Ver Auditoria / Clube IA';
    return;
  }

  resultBox.classList.remove('hidden');
  diffBox?.classList.add('hidden');
  if (sendClubBtn) sendClubBtn.textContent = `🔍 Clube IA (${clubAudit.score}%)`;
  document.getElementById('clubScoreValue').textContent = `${clubAudit.score}%`;
  const badge = document.getElementById('clubScoreBadge');
  badge.textContent = clubAudit.score >= 85
    ? '✅ Auto-auditoria Clube IA (85%+) — Pronto!'
    : clubAudit.score >= 70
    ? '⚠️ Auto-auditoria entre 70% e 84% — Pode lapidar'
    : '❌ Abaixo de 70% — Clique em Auditar';
  document.getElementById('clubVerdict').textContent = `${clubAudit.verdict || ''} ${generatedBy ? `(${generatedBy})` : ''}`.trim();
  document.getElementById('clubKeepList').innerHTML = (clubAudit.keep || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('');
  document.getElementById('clubAdjustList').innerHTML = (clubAudit.adjust || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('');
  document.getElementById('clubBlockerList').innerHTML = (clubAudit.blockers || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('');
}

function updateScriptIntelligenceUI() {
  const scriptEl = document.getElementById('o_script');
  const onScreenEl = document.getElementById('o_onScreenText');
  const safeHintEl = document.getElementById('onScreenSafeHint');
  const beatEl = document.getElementById('beatTimerSummary');
  const humanBadge = document.getElementById('humanScoreBadge');
  const humanDetails = document.getElementById('humanScoreDetails');
  const creator = getActiveCreator();

  if (onScreenEl && safeHintEl) {
    const words = (onScreenEl.value || '').trim().split(/\s+/).filter(Boolean).length;
    safeHintEl.textContent = words <= 6
      ? `${words} pal. • ideal até 6 pal. (zona segura y=230..1440)`
      : `${words} pal. • ⚠️ tente encurtar para até 6 pal.`;
    safeHintEl.style.color = words > 8 ? 'var(--red)' : 'var(--muted)';
  }

  const rawScript = scriptEl?.value || '';
  if (beatEl) {
    const beats = analyzeBeatsOptional(rawScript);
    if (!beats.totalWords) {
      beatEl.textContent = '';
    } else if (beats.blocks.length) {
      beatEl.textContent = `⏱️ Ritmo opcional: ${beats.blocks.map((b) => `${b.label} ~${b.secs}s`).join(' • ')}`;
    } else {
      beatEl.textContent = `⏱️ Leitura corrida: ~${beats.totalWords} pal. (~${beats.totalSeconds}s)`;
    }
  }

  if (humanBadge && humanDetails) {
    const rep = detectHumanScorePtBr(rawScript, creator?.forbiddenWords || '');
    humanBadge.textContent = `Humano: ${rep.overall}% (${rep.verdict})`;
    humanBadge.style.color = rep.overall >= 85 ? 'var(--green)' : rep.overall >= 70 ? 'var(--orange)' : 'var(--red)';
    if (rep.warnings.length && rawScript.trim()) {
      humanDetails.textContent = `💡 ${rep.warnings[0]}`;
    } else if (rawScript.trim()) {
      humanDetails.textContent = `Ritmo ${rep.checks.ritmo}% • Especificidade ${rep.checks.especificidade}% • Assinatura ${rep.checks.assinatura}% • Voz PT-BR ${rep.checks.voz}%`;
    } else {
      humanDetails.textContent = '';
    }
  }
}

function updateHeadlineHookScore() {
  const badge = document.getElementById('headlineHookScoreBadge');
  const hl = document.getElementById('o_selectedHeadline')?.value || '';
  if (!badge) return;
  if (!hl.trim()) {
    badge.textContent = 'Hook Score: --';
    badge.style.color = '';
    return;
  }
  const scored = scoreHookPtBr(hl);
  badge.textContent = `Hook ${scored.score}/20 • ${scored.formula.split(' ')[0]}`;
  badge.title = `${scored.formula} (${scored.label})`;
  badge.style.color = scored.score >= 15 ? 'var(--green)' : scored.score >= 11 ? 'var(--orange)' : 'var(--red)';
}

function updateCaptionLinterUI() {
  const capEl = document.getElementById('o_caption');
  const previewEl = document.getElementById('cap_preview125');
  const badgesEl = document.getElementById('cap_lintBadges');
  const issuesEl = document.getElementById('cap_lintIssues');
  if (!capEl || !previewEl || !badgesEl || !issuesEl) return;

  const job = document.getElementById('cap_jobSelect')?.value || 'A';
  const keywords = document.getElementById('cap_keywordsInput')?.value || '';
  const lint = lintCaptionPtBr(capEl.value, { job, keywords });

  previewEl.textContent = lint.visible125
    ? `${lint.visible125}${capEl.value.trim().length > 125 ? ' ... mais' : ''}`
    : 'Sua 1ª linha aparecerá aqui como prévia do corte "... mais" do feed.';

  const statusColor = lint.status === 'PRONTO' ? 'var(--green)' : lint.status === 'AJUSTAR' ? 'var(--orange)' : 'var(--red)';
  badgesEl.innerHTML = `
    <span class="badge-pill" style="color:${statusColor};">${escapeHtml(lint.status)}</span>
    <span class="badge-pill">${lint.firstLineLen}/125 chars</span>
    <span class="badge-pill">${lint.hashtagCount} hashtags</span>
    <span class="badge-pill">CTA: ${lint.ctaMatches.length}</span>
  `;

  issuesEl.innerHTML = [
    ...lint.issues.map((m) => `<div class="lint-line lint-err">⚠️ ${escapeHtml(m)}</div>`),
    ...lint.passes.map((m) => `<div class="lint-line lint-ok">✓ ${escapeHtml(m)}</div>`)
  ].join('');
}

function renderHookFormulaDrawer() {
  const listEl = document.getElementById('hookFormulaList');
  if (!listEl) return;
  listEl.innerHTML = HOOK_FORMULAS.map((f) => `
    <button type="button" class="hook-formula-item" data-template="${escapeHtml(f.template)}">
      <div class="hook-formula-top">
        <strong>#${f.id} ${escapeHtml(f.name)}</strong>
        <span class="badge-pill">${escapeHtml(f.bestFor)}</span>
      </div>
      <div class="muted-xs mt-4">${escapeHtml(f.example)}</div>
    </button>
  `).join('');

  listEl.querySelectorAll('.hook-formula-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const topicEl = document.getElementById('f_topic');
      const tpl = btn.dataset.template || '';
      topicEl.value = topicEl.value.trim() ? `${tpl} — Tema: ${topicEl.value.trim()}` : tpl;
      document.getElementById('hookPickerBox')?.classList.add('hidden');
      showToast('Fórmula inserida no campo Tema! Personalize entre colchetes.', 'ok');
    });
  });
}

function renderCarouselPreview() {
  const canvas = document.getElementById('car_canvas');
  const listEl = document.getElementById('car_slidesList');
  if (!canvas || !listEl) return;

  const creator = getActiveCreator();
  const theme = document.getElementById('car_themeSelect')?.value || 'light';
  const accentColor = creator?.brandColor || '#5E5CE6';
  const handle = creator?.handle || '@criador';

  if (!currentCarouselSlides.length) {
    listEl.innerHTML = '<p class="muted-sm">Gere um carrossel acima ou puxe o tema do roteiro atual.</p>';
    renderCarouselSlideCanvas(canvas, {
      title: 'Carrossel 1080×1350',
      body: 'Gere seus slides estratégicos em PT-BR e baixe todos os PNGs prontos.',
      slideIndex: 0,
      totalSlides: 1,
      handle,
      accentColor,
      theme,
      isCover: true
    });
    return;
  }

  activeCarouselSlideIdx = Math.max(0, Math.min(activeCarouselSlideIdx, currentCarouselSlides.length - 1));
  const cur = currentCarouselSlides[activeCarouselSlideIdx];

  renderCarouselSlideCanvas(canvas, {
    title: cur.title || '',
    body: cur.body || '',
    slideIndex: activeCarouselSlideIdx,
    totalSlides: currentCarouselSlides.length,
    handle,
    accentColor,
    theme,
    isCover: Boolean(cur.isCover),
    isCta: Boolean(cur.isCta)
  });

  listEl.innerHTML = currentCarouselSlides.map((s, idx) => `
    <div class="carousel-slide-card ${idx === activeCarouselSlideIdx ? 'active' : ''}" data-idx="${idx}">
      <div class="label-between">
        <strong>Slide ${idx + 1} ${s.isCover ? '(Capa)' : s.isCta ? '(CTA)' : ''}</strong>
        <button type="button" class="btn btn-secondary btn-xs car-select-btn" data-idx="${idx}">👁️ Preview</button>
      </div>
      <input type="text" class="input mt-6 car-edit-title" data-idx="${idx}" value="${escapeHtml(s.title || '')}" placeholder="Título do slide" />
      <textarea class="input mt-6 car-edit-body" data-idx="${idx}" rows="2" placeholder="Texto do slide">${escapeHtml(s.body || '')}</textarea>
    </div>
  `).join('');

  listEl.querySelectorAll('.car-select-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCarouselSlideIdx = Number(btn.dataset.idx);
      renderCarouselPreview();
    });
  });
  listEl.querySelectorAll('.car-edit-title').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.idx);
      currentCarouselSlides[idx].title = e.target.value;
      activeCarouselSlideIdx = idx;
      renderCarouselSlideCanvas(canvas, {
        ...currentCarouselSlides[idx],
        slideIndex: idx,
        totalSlides: currentCarouselSlides.length,
        handle,
        accentColor,
        theme
      });
    });
  });
  listEl.querySelectorAll('.car-edit-body').forEach((ta) => {
    ta.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.idx);
      currentCarouselSlides[idx].body = e.target.value;
      activeCarouselSlideIdx = idx;
      renderCarouselSlideCanvas(canvas, {
        ...currentCarouselSlides[idx],
        slideIndex: idx,
        totalSlides: currentCarouselSlides.length,
        handle,
        accentColor,
        theme
      });
    });
  });
}

function renderSwipeFile() {
  const listEl = document.getElementById('swipe_list');
  if (!listEl) return;
  const items = Array.isArray(state.swipeFile) ? state.swipeFile : [];
  if (!items.length) {
    listEl.innerHTML = '<p class="muted-sm">Nenhum gancho salvo ainda. Cole um gancho de referência acima para classificar e salvar.</p>';
    return;
  }

  listEl.innerHTML = items.map((item) => `
    <div class="swipe-item-card">
      <div class="label-between">
        <span class="badge-pill">${escapeHtml(item.formula || 'Fórmula')} • ${item.score || 0}/20</span>
        <span class="muted-xs">${escapeHtml(item.source || '')}</span>
      </div>
      <div class="mt-6"><strong>"${escapeHtml(item.hook)}"</strong></div>
      ${item.notes ? `<div class="muted-xs mt-4">💡 ${escapeHtml(item.notes)}</div>` : ''}
      <div class="inline-controls mt-8">
        <button type="button" class="btn btn-gradient btn-xs use-swipe-btn" data-hook="${escapeHtml(item.hook)}">🏭 Usar na Fábrica</button>
        <button type="button" class="btn btn-danger-outline btn-xs del-swipe-btn" data-id="${escapeHtml(item.id)}">✕</button>
      </div>
    </div>
  `).join('');

  listEl.querySelectorAll('.use-swipe-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('f_topic').value = btn.dataset.hook || '';
      switchTab('tab-factory', 'out-script');
      showToast('Gancho do Swipe File enviado para a Fábrica!', 'ok');
    });
  });

  listEl.querySelectorAll('.del-swipe-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.swipeFile = (state.swipeFile || []).filter((i) => i.id !== btn.dataset.id);
      await persist();
      renderSwipeFile();
    });
  });
}

const DAILY_ENGAGE_ITEMS = [
  { key: 'replies', label: 'Responder comentários novos com pergunta aberta (15 min)' },
  { key: 'dms', label: 'Responder Directs e entregas de palavra-chave do dia' },
  { key: 'peers', label: 'Comentar com opinião real em 5 perfis do nicho' },
  { key: 'stories', label: 'Publicar sequência de Stories com 1 sticker de interação' },
  { key: 'cta', label: 'Conferir se o post de hoje tem CTA único e 1ª linha limpa' }
];

function renderDailyEngagementChecklist() {
  const box = document.getElementById('dailyEngagementChecklist');
  if (!box) return;
  const todayKey = new Date().toISOString().slice(0, 10);
  const doneMap = (state.dailyEngagement && state.dailyEngagement[todayKey]) || {};

  box.innerHTML = DAILY_ENGAGE_ITEMS.map((item) => `
    <label class="daily-check-item ${doneMap[item.key] ? 'done' : ''}">
      <input type="checkbox" class="daily-engage-cb" data-key="${item.key}" ${doneMap[item.key] ? 'checked' : ''} />
      <span>${escapeHtml(item.label)}</span>
    </label>
  `).join('');

  box.querySelectorAll('.daily-engage-cb').forEach((cb) => {
    cb.addEventListener('change', async () => {
      state.dailyEngagement = state.dailyEngagement || {};
      state.dailyEngagement[todayKey] = state.dailyEngagement[todayKey] || {};
      state.dailyEngagement[todayKey][cb.dataset.key] = cb.checked;
      await persist();
      renderDailyEngagementChecklist();
    });
  });
}

function wireIgAgentFeatures() {
  // Carousel 4:5 Studio
  document.getElementById('car_themeSelect')?.addEventListener('change', renderCarouselPreview);

  document.getElementById('car_useCurrentScriptBtn')?.addEventListener('click', () => {
    const title = document.getElementById('o_title')?.value.trim() || document.getElementById('f_topic')?.value.trim();
    if (!title) {
      showToast('Preencha ou gere um roteiro primeiro para puxar o tema.', 'err');
      return;
    }
    const topicEl = document.getElementById('car_topicInput');
    if (topicEl) topicEl.value = title;
    showToast('Tema puxado do roteiro atual!', 'ok');
  });

  document.getElementById('car_generateBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('car_generateBtn');
    const topic = document.getElementById('car_topicInput')?.value.trim()
      || document.getElementById('o_title')?.value.trim()
      || document.getElementById('f_topic')?.value.trim();
    if (!topic) {
      showToast('Informe um tema para o carrossel.', 'err');
      return;
    }
    try {
      const res = await runWithStatusTicker(btn, 'Gerando Carrossel...', (onStatus) =>
        generateCarouselSlides({
          creator: getActiveCreator(),
          topic,
          sourceScript: document.getElementById('o_script')?.value || '',
          slideCount: Number(document.getElementById('car_slideCount')?.value || 6),
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );
      currentCarouselSlides = res.slides || [];
      activeCarouselSlideIdx = 0;
      renderCarouselPreview();
      document.getElementById('car_downloadAllBtn')?.classList.toggle('hidden', !currentCarouselSlides.length);
      const capBox = document.getElementById('car_captionBox');
      if (capBox) {
        if (res.caption) {
          capBox.innerHTML = `<strong>Legenda sugerida (${escapeHtml(res.generatedBy)}):</strong><pre class="ep-preview-script mt-6">${escapeHtml(res.caption)}</pre><button type="button" class="btn btn-secondary btn-xs mt-8" id="car_copyCapBtn">📋 Copiar Legenda do Carrossel</button>`;
          capBox.classList.remove('hidden');
          document.getElementById('car_copyCapBtn')?.addEventListener('click', () => copyText(res.caption));
        } else {
          capBox.classList.add('hidden');
        }
      }
      showToast(`Carrossel gerado (${currentCarouselSlides.length} slides) via ${res.generatedBy}!`, 'ok');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  document.getElementById('car_downloadAllBtn')?.addEventListener('click', async () => {
    if (!currentCarouselSlides.length) return;
    const canvas = document.getElementById('car_canvas');
    const creator = getActiveCreator();
    const theme = document.getElementById('car_themeSelect')?.value || 'light';
    const accentColor = creator?.brandColor || '#5E5CE6';
    const handle = creator?.handle || '@criador';

    for (let i = 0; i < currentCarouselSlides.length; i++) {
      const s = currentCarouselSlides[i];
      renderCarouselSlideCanvas(canvas, {
        title: s.title || '',
        body: s.body || '',
        slideIndex: i,
        totalSlides: currentCarouselSlides.length,
        handle,
        accentColor,
        theme,
        isCover: Boolean(s.isCover),
        isCta: Boolean(s.isCta)
      });
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `carrossel-slide-${String(i + 1).padStart(2, '0')}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
      }
      await new Promise((r) => setTimeout(r, 220));
    }
    renderCarouselPreview();
    showToast(`${currentCarouselSlides.length} slides PNG (1080×1350) exportados!`, 'ok');
  });

  // Stories Sequence
  document.getElementById('st_generateBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('st_generateBtn');
    const listEl = document.getElementById('st_framesList');
    try {
      const res = await runWithStatusTicker(btn, 'Gerando Stories...', (onStatus) =>
        generateStoriesSequence({
          creator: getActiveCreator(),
          goal: document.getElementById('st_goalInput')?.value || 'Conexão + Direct',
          topic: document.getElementById('st_topicInput')?.value.trim() || document.getElementById('o_title')?.value.trim() || '',
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );
      listEl.innerHTML = (res.frames || []).map((f) => `
        <div class="sub-card" style="margin-bottom:0;">
          <div class="label-between">
            <strong>Story ${escapeHtml(String(f.frame || ''))}</strong>
            <span class="badge-pill">${escapeHtml(f.sticker || 'Sem sticker')}</span>
          </div>
          <p class="mt-6">${escapeHtml(f.text || '')}</p>
          <button type="button" class="btn btn-secondary btn-xs mt-8 copy-story-btn" data-text="${escapeHtml(f.text || '')}">📋 Copiar Texto</button>
        </div>
      `).join('');
      listEl.querySelectorAll('.copy-story-btn').forEach((b) => {
        b.addEventListener('click', () => copyText(b.dataset.text || ''));
      });
      showToast(`Sequência de Stories gerada via ${res.generatedBy}!`, 'ok');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  // Engagement (Comments, Replies, DM)
  document.getElementById('eng_generateBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('eng_generateBtn');
    const listEl = document.getElementById('eng_resultsList');
    try {
      const res = await runWithStatusTicker(btn, 'Gerando opções...', (onStatus) =>
        generateEngagementPack({
          creator: getActiveCreator(),
          mode: document.getElementById('eng_modeSelect')?.value || 'comment',
          contextText: document.getElementById('eng_contextInput')?.value || '',
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );
      listEl.innerHTML = (res.options || []).map((opt) => `
        <div class="sub-card" style="margin-bottom:0;">
          <div class="label-between">
            <strong>${escapeHtml(opt.label || 'Opção')}</strong>
            <button type="button" class="btn btn-secondary btn-xs copy-eng-btn" data-text="${escapeHtml(opt.text || '')}">📋 Copiar</button>
          </div>
          <p class="mt-6">${escapeHtml(opt.text || '')}</p>
        </div>
      `).join('');
      listEl.querySelectorAll('.copy-eng-btn').forEach((b) => {
        b.addEventListener('click', () => copyText(b.dataset.text || ''));
      });
      showToast(`3 opções humanizadas geradas via ${res.generatedBy}!`, 'ok');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  // Repurpose Long Asset -> 5 pautas (approve before writing scripts)
  document.getElementById('rep_generateBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('rep_generateBtn');
    const box = document.getElementById('rep_resultsBox');
    try {
      const res = await runWithStatusTicker(btn, 'Extraindo pautas...', (onStatus) =>
        repurposeLongContent({
          creator: getActiveCreator(),
          rawText: document.getElementById('rep_rawText')?.value || '',
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );
      box.innerHTML = (res.ideas || []).map((idea) => `
        <div class="radar-card">
          <div class="label-between">
            <span class="badge-pill">${escapeHtml(idea.format || 'Reels')}</span>
            <span class="muted-xs">${escapeHtml(res.generatedBy || '')}</span>
          </div>
          <h4>${escapeHtml(idea.title || '')}</h4>
          <p><strong>Base:</strong> ${escapeHtml(idea.bridge || '')}</p>
          <p class="muted-xs"><strong>Execução:</strong> ${escapeHtml(idea.angle || '')}</p>
          <button type="button" class="btn btn-gradient btn-sm mt-8 use-rep-idea-btn"
            data-title="${escapeHtml(idea.title || '')}"
            data-model="${escapeHtml(idea.modelId || 'codigo_viral')}"
            data-bridge="${escapeHtml(idea.bridge || '')}"
            data-angle="${escapeHtml(idea.angle || '')}"
            data-format="${escapeHtml(idea.format || '')}">
            🏭 Enviar para Fábrica / Carrossel
          </button>
        </div>
      `).join('');

      box.querySelectorAll('.use-rep-idea-btn').forEach((b) => {
        b.addEventListener('click', () => {
          const fmt = (b.dataset.format || '').toLowerCase();
          if (fmt.includes('carrossel')) {
            const topEl = document.getElementById('car_topicInput');
            if (topEl) topEl.value = b.dataset.title || '';
            switchTab('tab-factory', 'out-carousel');
            showToast('Pauta enviada para o Carrossel 4:5!', 'ok');
          } else {
            clearFactoryFields({ keepSeriesFree: true });
            document.getElementById('f_modelSelect').value = detectBestSeriesModelId({
              title: b.dataset.title || '',
              suggestedModelId: b.dataset.model || '',
              bridge: b.dataset.bridge || ''
            });
            document.getElementById('f_topic').value = b.dataset.title || '';
            document.getElementById('f_qProblem').value = b.dataset.bridge || '';
            document.getElementById('f_qLearn').value = b.dataset.angle || '';
            updateModelRuleHint();
            switchTab('tab-factory', 'out-script');
            showToast('Pauta aprovada e carregada na Fábrica!', 'ok');
          }
        });
      });
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  // Swipe File & Hook Score
  document.getElementById('swipe_analyzeSaveBtn')?.addEventListener('click', async () => {
    const hook = document.getElementById('swipe_hookInput')?.value.trim() || '';
    if (!hook) {
      showToast('Cole um gancho de referência primeiro.', 'err');
      return;
    }
    const source = document.getElementById('swipe_sourceInput')?.value.trim() || '';
    const notes = document.getElementById('swipe_notesInput')?.value.trim() || '';
    const scored = scoreHookPtBr(hook);

    const preview = document.getElementById('swipe_previewBox');
    if (preview) {
      preview.classList.remove('hidden');
      preview.innerHTML = `
        <strong>Hook Score: ${scored.score}/20 (${escapeHtml(scored.label)})</strong>
        <div class="muted-xs mt-4">Fórmula detectada: <strong>${escapeHtml(scored.formula)}</strong></div>
        <div class="muted-xs mt-4">${escapeHtml((scored.notes || []).join(' • '))}</div>
      `;
    }

    state.swipeFile = state.swipeFile || [];
    state.swipeFile.unshift({
      id: `sw_${Date.now()}`,
      hook,
      source,
      notes,
      score: scored.score,
      formula: scored.formula,
      createdAt: new Date().toISOString()
    });
    await persist();
    renderSwipeFile();
    document.getElementById('swipe_hookInput').value = '';
    document.getElementById('swipe_notesInput').value = '';
    showToast('Gancho classificado e salvo no Swipe File!', 'ok');
  });

  // Profile Audit (0-100)
  document.getElementById('prof_auditBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('prof_auditBtn');
    const box = document.getElementById('prof_resultBox');
    try {
      const res = await runWithStatusTicker(btn, 'Auditando Perfil...', (onStatus) =>
        auditInstagramProfile({
          creator: getActiveCreator(),
          profileText: document.getElementById('prof_input')?.value || '',
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="label-between">
          <strong>Nota do Perfil: ${escapeHtml(String(res.score || 0))}/100</strong>
          <span class="badge-pill">${escapeHtml(res.generatedBy || '')}</span>
        </div>
        <p class="muted-sm mt-6">${escapeHtml(res.summary || '')}</p>
        <div class="mt-8"><strong>O que corrigir:</strong><ul>${(res.fixes || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul></div>
        <div class="mt-8"><strong>Nome SEO sugerido:</strong> <code>${escapeHtml(res.rewrittenName || '')}</code></div>
        <div class="mt-8"><strong>Bio reescrita:</strong><pre class="ep-preview-script mt-4">${escapeHtml(res.rewrittenBio || '')}</pre></div>
      `;
      showToast('Auditoria de perfil concluída!', 'ok');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  // Insights Post-Mortem Audit
  document.getElementById('ins_auditBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('ins_auditBtn');
    const box = document.getElementById('ins_resultBox');
    try {
      const res = await runWithStatusTicker(btn, 'Auditando Métricas...', (onStatus) =>
        auditInstagramInsights({
          creator: getActiveCreator(),
          insightsText: document.getElementById('ins_input')?.value || '',
          apiKey: state.settings.geminiKey,
          modelName: state.settings.geminiModel,
          autoRoute: state.settings.autoRouteModel !== false,
          onStatus
        })
      );
      box.classList.remove('hidden');
      box.innerHTML = `
        <div class="label-between">
          <strong>Diagnóstico de Conteúdo</strong>
          <span class="badge-pill">${escapeHtml(res.generatedBy || '')}</span>
        </div>
        <div class="mt-8"><strong>✅ O que está funcionando:</strong><ul>${(res.working || []).map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></div>
        <div class="mt-8"><strong>🛑 O que parar de fazer:</strong><ul>${(res.stopDoing || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></div>
        <div class="mt-8"><strong>🎯 Próximos passos (7 dias):</strong><ul>${(res.nextMoves || []).map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul></div>
      `;
      showToast('Auditoria de métricas concluída!', 'ok');
    } catch (err) {
      showToast(err.message, 'err');
    }
  });

  renderCarouselPreview();
}
