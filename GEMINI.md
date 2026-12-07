# Reels Lab — Guia de Arquitetura e Regras para Desenvolvimento (Antigravity)

> Leia este arquivo sempre que abrir o projeto em um novo computador para manter continuidade total sem depender do histórico local de outro PC.

## 1. Visão Geral
- **App**: **Reels Lab** — PWA estático em HTML/CSS/ES Modules (zero build, compatível com GitHub Pages).
- **Estética**: Minimalista estilo Apple (glassmorphism claro/escuro com cantos arredondados e gradiente roxo suave nos botões principais).
- **Persistência**: IndexedDB (`ReelsLabDB`) com espelho em `localStorage` (`reels_lab_fallback_v1`) + sincronização bidirecional opcional com Google Drive via Google Apps Script (`google-apps-script.gs`).
- **PWA / Ícones**: Ícones PNG pretos minimalistas (`favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`). Não recriar `icon.svg`. No topo do app não há ícone ao lado de *Reels Lab Studio*.

## 2. Mapa de Arquivos (Reels Lab 2.0 / V19)
- `index.html`: Estrutura unificada em **3 abas principais** (`tab-factory` = Estúdio Tudo-em-1, `tab-radar` = Radar & Pautas, `tab-library` = Biblioteca, DNA & IG) e modais (`aiModal`, `driveModal`, `coverExportModal`), mantendo compatibilidade com subtabs e seletores legados.
- `styles.css`: Tema claro/escuro, responsividade mobile e estilos do Portal Google News, X Trends + Busca no X, Documentos de Marca, Rate Limits, Carrossel 1080×1350, Linter de Legenda, Swipe File e Picker de Ganchos.
- `sw.js`: Service Worker (`CACHE_NAME = 'reels-lab-v19'`). **Sempre incrementar a versão quando editar HTML/CSS/JS.**
- `manifest.json`: Metadados PWA.
- `google-apps-script.gs`: Backend gratuito na conta Google do usuário (`v14`, salva documentos de marca na pasta `_documentos/` do perfil). **Sempre orientar atualizar no `script.google.com` e publicar "Nova versão" quando esse arquivo mudar.**
- `js/data-professions.js`: Modelos estruturais (`SERIES_MODELS`, incluindo `livre_ia` = Livre IA / Geralzão), Código Viral (`VIRAL_CODE`), catálogo das 33 profissões (`PROFESSIONS`) e Guia Destrava (`EXTRA_1_FAQ`).
- `js/storage.js`: Persistência IndexedDB/localStorage (perfil inicial neutro em aberto, `referenceDocs`, `brandBriefing`, `autoRouteModel: true`, `swipeFile`, `dailyEngagement`) + sincronização bidirecional com Drive.
- `js/ig-agent.js`: Motor local zero-API em **PT-BR padrão Versão B** (`HOOK_FORMULAS` com 26 fórmulas, `scoreHookPtBr`, `humanizeTextPtBr`, `detectHumanScorePtBr`, `stripScriptForTeleprompter`, `analyzeBeatsOptional`, `lintCaptionPtBr`, `renderCarouselSlideCanvas` 1080×1350).
- `js/gemini.js`: Cliente Gemini API com **Roteamento Híbrido Inteligente** (`autoRouteModel` ativo por padrão: triagem rápida em `gemini-3.5-flash-lite`; **Radar/curadoria (`radar`), roteiros, documentos de marca e auditorias usam o motor criativo principal selecionado** com fallback automático), `fetchGoogleNewsAllCategories` com busca da bolha (`🎯 Sua Bolha`), `searchXTopicTrends`, leitor de PDF/TXT/MD (`extractTextFromUploadedFile` + `synthesizeBrandBriefing`) e `generateCompleteEpisode` com **auto-auditoria Clube IA (meta 85%+)**.
- `js/cover-studio.js`: Renderização e exportação das capas 9:16 (1080×1920) em Canvas.
- `js/app.js`: Orquestração da UI, eventos, modais e fluxos entre as 3 abas.

## 3. Regras Inegociáveis do Produto (Reels Lab 2.0 / Versão B)
1. **Roteiro de Reels PT-BR (Versão B) & Economia de API**:
   - Modelo **`livre_ia` (Geralzão Estratégico)** disponível e padrão em roteiros avulsos sem série, permitindo narrativa livre sem fórmulas engessadas.
   - Manter **fala corrida natural e conversacional em português** (entrega calma e segura, sem picotar em frases telegráficas). O Beat Timer é puramente referência visual opcional.
   - Auto-auditoria integrada do Clube IA mira **mínimo 85%**, zero travas, zero travessões (`U+2014`) ou meia-risca (`U+2013`), zero palavras proibidas e texto limpo sem `[colchetes]` no Teleprompter.
   - Legenda segue regra PT-BR: 1ª linha até 125 caracteres (antes do `... mais`, sem saudação/link/hashtag), 2 a 3 termos SEO naturais, 1 CTA único e 3 a 5 hashtags específicas (nunca `#viral`, `#fyp`, `#reelsviral`, `#explorepage`).
   - Texto fixo na zona segura `1080×1920` (`y=230..1440`, mantendo `230px` da direita livres).
   - **Documentos de Marca (Primal Branding PDF/TXT/MD):** anexados em **DNA do Criador**, sintetizados em `creator.brandBriefing` (injetado em `buildCreatorContext`) e exportados para `<Perfil>/_documentos/` no Google Drive (`v14`).
2. **Radar de Trends 100% Real (Aprovação antes de gerar)**:
   - **Google Notícias**: botão **🔄 Atualizar** busca todas as 7 editorias + **`🎯 Sua Bolha`** (`buildCreatorBubbleQuery`) de uma só vez; curadoria de pontes usa o motor principal escolhido; seleção múltipla persiste entre categorias e gera apenas ângulos para aprovação.
   - **𝕏 Trending Topics Brasil (3 dias) + Busca Livre no X (`searchXTopicTrends`)**: além do ranking dos 3 dias, permite pesquisar qualquer assunto/hashtag ao vivo no X e selecionar resultados para gerar pautas.
   - Botão **📋 Briefing (Chat)** copia contexto curado caso o usuário queira debater fora antes de roteirizar.
3. **Perfis Bidirecionais no Google Drive**:
   - Snapshots individuais ficam em `Reels Lab - Studio/_perfis/profile_<creatorId>.json`, além do `reels-lab-database.json` mesclado e das pastas legíveis por criador/série.
4. **Pastas, Roteiros Avulsos e Prévia Inline**:
   - Roteiros podem ser salvos sem pasta (**Sem Pasta Definida**) e movidos/renumerados inline depois (`📁 Mover / Parte`).

## 4. Verificação e Deploy entre Computadores
- Valide IDs DOM entre `index.html` e `js/app.js`, exports/imports ES Module, duplicação de funções de topo e ausência de `\u2014`, `\u2013`, `destravar` e `#reelsviral` no fallback offline antes de publicar no GitHub Pages.
