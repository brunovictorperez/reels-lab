# ▶ Reels Lab 2.0 — Estúdio Tudo-em-1 de Conteúdo & Reels Virais

Aplicativo Web e **PWA (instalável no celular e computador)** construído com base nas metodologias **O Meu Modelo de Reels**, **Guia de 33 Profissões / 165 Ideias**, **Código Viral** e suíte completa do **Instagram Agent em PT-BR (Versão B)**.

Não precisa de servidor pago, Node.js ou banco de dados externo: basta subir no **GitHub Pages** (gratuito) e usar.

---

## ✨ O que há de novo no Reels Lab 2.0

1. **⚡ Estúdio Tudo-em-1 (3 Abas Limpas):** Fluxo unificado em **Estúdio Tudo-em-1**, **Radar & Pautas** e **Biblioteca, DNA & IG**, preservando 100% dos seus perfis, séries e episódios do IndexedDB/Google Drive.
2. **🤖 Roteamento Híbrido Inteligente + Auto-Auditoria Clube IA (85%+):**
   - Tarefas de triagem/radar usam automaticamente modelos leves de maior cota diária (`gemini-3.5-flash-lite`), reservando seu motor criativo principal para roteiro, carrossel e auditorias (com fallback rápido em caso de `503 high demand`).
   - A Fábrica gera o pacote completo **já auditado no Clube IA (meta ≥ 85%)** na mesma chamada, com fala corrida natural em português (Versão B), zero travessões e leitura limpa sem `[colchetes]` no **Teleprompter**.
3. **📡 Radar Multi-Categoria com Aprovação Prévia:** Botão **🔄 Atualizar** carrega todas as categorias do Google Notícias de uma só vez; sua seleção persiste ao alternar categorias e gera apenas ângulos para aprovação (nunca roteiros inteiros sem revisão) + botão **📋 Briefing (Chat)**.
4. **📸 Suíte Instagram-Agent PT-BR Completa:**
   - **26 Fórmulas de Gancho + Hook Score** + **Humanizador PT-BR (0 API)** + **Linter de Legenda** (prévia dos 125 primeiros caracteres antes do `... mais`, SEO, CTA único e 3–5 hashtags)
   - **Estúdio de Capa 9:16** e **Construtor de Carrossel 4:5 (`1080×1350 PNG`)**
   - **Stories com Stickers**, **Comentários / Respostas / DM humanizados**, **Repurpose de Conteúdo Longo**, **Swipe File**, **Auditoria de Perfil (0–100)**, **Auditoria de Métricas** e **Checklist Diário de Engajamento**.

---

## 🧠 Como funciona a Memória (Gratuita)

1. **Memória Automática no Navegador (`IndexedDB`):** Tudo o que você cria (perfis, séries, roteiros, capas 9:16 e grade semanal) fica salvo automaticamente no seu aparelho.
2. **Backup em Arquivo (`.json`):** Exporte e restaure seus dados em segundos dentro de **Memória & Drive**.
3. **Sincronização Gratuita com seu Google Drive:**
   - Acesse [script.google.com](https://script.google.com) logado na sua conta Google e crie um **Novo projeto**.
   - Cole o conteúdo do arquivo [`google-apps-script.gs`](./google-apps-script.gs).
   - Clique em **Implantar → Nova implantação → App da Web** (*Executar como: Eu* | *Quem pode acessar: Qualquer pessoa*).
   - Cole a URL gerada dentro do Reels Lab no botão **Memória & Drive** e clique em **Salvar no Drive Agora**. O app criará automaticamente a pasta `Reels Lab - Studio` com subpastas para cada criador e série!

---

## 🤖 Como ativar a IA (Google Gemini API)

1. Acesse [aistudio.google.com/apikey](https://aistudio.google.com/apikey) com sua conta Google.
2. Clique em **Create API key** e copie a chave.
3. No topo do Reels Lab, clique em **IA: Modo Local** e cole sua chave (ela fica salva apenas no seu navegador).

---

## 🚀 Como publicar no GitHub Pages (Gratuito)

1. Crie um repositório no seu GitHub (ex: `reels-lab`).
2. Envie todos os arquivos desta pasta para o repositório:
   ```bash
   git add .
   git commit -m "Versão inicial do Reels Lab"
   git branch -M main
   git remote add origin https://github.com/SEU_USUARIO/reels-lab.git
   git push -u origin main
   ```
3. No GitHub, vá em **Settings → Pages**, escolha **Deploy from a branch** (`main` / `/ (root)`) e salve.
4. Em ~1 minuto seu link estará no ar! Abra no navegador do celular ou computador e clique em **"Adicionar à tela inicial / Instalar App"** para usar como aplicativo nativo.

---

## 💻 Como rodar localmente

```bash
python3 -m http.server 8765
```
Depois abra `http://localhost:8765` no navegador.
