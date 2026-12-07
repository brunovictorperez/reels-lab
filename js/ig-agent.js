/**
 * Motor Local PT-BR do Instagram Agent para o Reels Lab 2.0
 * - 26 Fórmulas de Gancho localizadas para PT-BR + classificador e Hook Score (0 API)
 * - Humanizador PT-BR (remove caracteres invisíveis, travessões U+2014/U+2013, clichês e palavras proibidas)
 * - Detector de Score Humano (5 sinais calibrados para fala fluida em português)
 * - Beat Timer opcional (referência de ritmo sem forçar reescrita picotada)
 * - Limpador de Roteiro para Teleprompter (remove colchetes de tempo)
 * - Linter de Legenda PT-BR (corte 125 chars, 2-3 termos SEO, máx. 1 CTA, 3-5 hashtags específicas)
 * - Renderizador de Slides de Carrossel 1080x1350 (4:5) em Canvas PNG
 */

export const HOOK_FORMULAS = [
  {
    id: 1,
    name: 'Confissão de Custo',
    template: '{Valor ou prejuízo concreto} foi o que {um erro específico} me custou.',
    example: 'R$ 18 mil foi o que uma única cláusula esquecida no contrato me custou.',
    onScreen: 'ERRO DE R$ 18 MIL',
    bestFor: 'Autoridade e confiança rápida. Vídeos em que você assume um erro real retêm até o fim.',
    match: /(?:r\$|\$)\s?\d[\d.,]*\s+(?:foi|é|era|custou)|custou\s+(?:caro|r\$|\$|\d)|preju[ií]zo\s+de\s+(?:r\$|\d)|perdi\s+(?:r\$|\d)/i
  },
  {
    id: 2,
    name: 'Comando Negativo',
    template: 'Pare de {hábito comum}. Faça {alternativa prática} no lugar.',
    example: 'Pare de postar 3 vezes por dia no automático. Poste 2 bem feitas e responda comentários por 1 hora.',
    onScreen: 'PARE DE POSTAR TODO DIA',
    bestFor: 'Salvamentos e debate nos comentários. O imperativo trava o scroll na hora.',
    match: /^\s*(?:pare|chega|nunca|jamais|n[aã]o\s+(?:fa[çc]a|compre|poste|use|caia|acredite|escolha|comece))\b/i
  },
  {
    id: 3,
    name: 'O Que Ninguém Te Conta',
    template: 'Ninguém te conta que {verdade desconfortável sobre o que querem}.',
    example: 'Ninguém te conta que o problema da sua sala não é o sofá, é a circulação errada.',
    onScreen: 'NINGUÉM TE CONTA ISSO',
    bestFor: 'Alcance em público novo. Posiciona você como quem fala o que o mercado esconde.',
    match: /\b(?:ningu[ée]m\s+(?:te\s+)?(?:conta|fala|diz|explica|ensina|mostra)|o\s+que\s+(?:ningu[ée]m|poucos)\s+(?:te\s+)?(?:contam|falam|dizem))\b/i
  },
  {
    id: 4,
    name: 'A Substituição Inteligente',
    template: '{Essa solução} substituiu {coisa cara/complexa} por {custo menor}.',
    example: 'Esse ajuste simples na planta substituiu uma reforma de R$ 40 mil sem quebrar uma parede.',
    onScreen: 'SEM QUEBRAR NADA',
    bestFor: 'Demonstrações práticas e comparativos de custo-benefício.',
    match: /\b(?:substituiu|trocou|dispensou|economizou|em\s+vez\s+de\s+(?:pagar|gastar|quebrar))\b/i
  },
  {
    id: 5,
    name: 'Colapso de Tempo',
    template: 'Isso levava {tempo longo}. Agora leva {tempo curto}.',
    example: 'Fechar um orçamento levava 5 horas. Hoje eu resolvo em 20 minutos.',
    onScreen: '5 HORAS → 20 MIN',
    bestFor: 'Vídeos de método e processo em que o ganho de velocidade é claro.',
    match: /\b(?:levava|demorava|gastava)\s+\d+|agora\s+(?:leva|demora|fa[çc]o\s+em)\s+\d+|\b\d+\s*(?:h|horas?|min|minutos?)\s*(?:->|→|para|em)\s*\d+/i
  },
  {
    id: 6,
    name: 'O Recibo (Teste Real)',
    template: 'Eu testei {ação} por {N dias}. Aqui estão os números reais.',
    example: 'Eu apliquei esse formato por 30 dias seguidos e olha o que aconteceu com os pedidos no Direct.',
    onScreen: '30 DIAS. NÚMEROS REAIS.',
    bestFor: 'Experimentos com prova na tela ou resultado concreto.',
    match: /\b(?:testei|apliquei|fiz\s+isso)\s+por\s+\d+\s+(?:dias?|semanas?|meses?)|n[uú]meros\s+reais|aqui\s+est[aã]o\s+os\s+dados/i
  },
  {
    id: 7,
    name: 'Jeito Errado, Jeito Certo',
    template: 'Você está fazendo {coisa} do jeito errado, e a culpa não é sua. {A correção}.',
    example: 'Você está escolhendo a iluminação errada e não é culpa sua. A loja nunca explica temperatura de cor.',
    onScreen: 'VOCÊ FAZ ISSO ERRADO',
    bestFor: 'Ensinar corrigindo um erro comum sem parecer arrogante.',
    match: /\b(?:jeito\s+errado|fazendo\s+(?:isso\s+)?errado|maior\s+erro|erro\s+(?:silencioso|comum|cl[aá]ssico))\b/i
  },
  {
    id: 8,
    name: 'Bastidores de Quem Vive Disso',
    template: 'Eu passei {N anos} {dentro da área}. Aqui está o que nunca falam em voz alta.',
    example: 'Eu passei 10 anos acompanhando obras e tem uma coisa que nunca aparece no Instagram.',
    onScreen: '10 ANOS DE BASTIDOR',
    bestFor: 'Autoridade construída com experiência real de mercado.',
    match: /\b(?:passei|tenho|s[aã]o)\s+\d+\s*\+?\s*anos\b|\bnunca\s+(?:falam|contam|mostram)\s+em\s+voz\s+alta/i
  },
  {
    id: 9,
    name: 'Copie Isto',
    template: 'Salva e copia {esse modelo/critério}. Levei {tempo} para acertar.',
    example: 'Copia esses 3 critérios antes de aprovar qualquer marcenaria. Evita dor de cabeça por anos.',
    onScreen: 'COPIA ESSE CRITÉRIO',
    bestFor: 'Salvamentos e envios no Direct (checklists, modelos e frases prontas).',
    match: /^\s*(?:copia|salva|rouba|pega)\s+(?:esse|essa|este|esta|meu|minha)|aqui\s+est[aá]\s+o\s+modelo/i
  },
  {
    id: 10,
    name: 'Se Você Vive Isso, Assista',
    template: 'Se você {situação específica}, os próximos {N segundos} resolvem isso.',
    example: 'Se a sua casa parece apertada mesmo tendo metragem boa, os próximos 35 segundos explicam por quê.',
    onScreen: 'CASA APERTADA?',
    bestFor: 'Qualificar audiência compradora e filtrar curiosos.',
    match: /^\s*se\s+(?:voc[eê]|tu|a\s+sua|o\s+seu)\b/i
  },
  {
    id: 11,
    name: 'Lista Com Favorito',
    template: '{N} {ajustes} que {resultado}. O número {K} é o que quase ninguém aplica.',
    example: '4 erros que encarecem sua reforma. O número 3 é o que estoura o orçamento sem você perceber.',
    onScreen: '4 ERROS. O #3 É O PIOR.',
    bestFor: 'Retenção no meio do vídeo: prometer o melhor item segura quem está assistindo.',
    match: /^\s*\d+\s+\w+.*\b(?:o\s+(?:n[uú]mero\s+)?\d+|o\s+[uú]ltimo|esse\s+\d+)\b/i
  },
  {
    id: 12,
    name: 'A Objeção Real',
    template: '"{Objeção exata do cliente}." Certo. Olha a versão que funciona mesmo assim.',
    example: '"Não tenho tempo para cuidar de projeto." Certo. É exatamente por isso que precisa de método antes.',
    onScreen: '"NÃO TENHO TEMPO"',
    bestFor: 'Fundo de funil: responder exatamente o que trava a venda.',
    match: /^\s*["“'].{5,110}["”']/i
  },
  {
    id: 13,
    name: 'Antes e Depois na Tela',
    template: 'Olha como era {antes}. Olha como ficou {depois}. Mudamos uma única coisa.',
    example: 'Esse apartamento tinha 3 corredores mortos. Tiramos uma parede e a sala dobrou de uso.',
    onScreen: 'ANTES  /  DEPOIS',
    bestFor: 'Transformações visuais rápidas (prova na imagem).',
    match: /\b(?:antes\s+e\s+depois|olha\s+como\s+(?:era|ficou)|era\s+assim.*ficou\s+assim)\b/i
  },
  {
    id: 14,
    name: 'Chamada Direta de Grupo',
    template: '{Grupo específico}, esse é o ponto que vocês estão ignorando.',
    example: 'Quem vai comprar apartamento na planta este ano: confere essa medida antes de assinar.',
    onScreen: 'COMPRANDO NA PLANTA?',
    bestFor: 'Compartilhamentos (as pessoas marcam ou enviam para quem se encaixa).',
    match: /^\s*(?:a\s+mulher|a\s+pessoa|o\s+homem|a\s+m[aã]e|o\s+profissional|quem\s+(?:vai|quer|tem|trabalha)|arquitetos?|m[ée]dicos?|donos?)\b/i
  },
  {
    id: 15,
    name: 'Histórico de Fracasso Que Virou',
    template: 'Meus primeiros {N} {esforços} não deram em nada. Isso aqui mudou o jogo.',
    example: 'Meus primeiros 30 vídeos não passaram de 400 visualizações até eu mudar os primeiros 2 segundos.',
    onScreen: '30 FLOPS ATÉ ISSO',
    bestFor: 'Conexão genuína com quem está começando.',
    match: /\b(?:meus|minhas)\s+primeir[oa]s\s+\d+\b|\bprimeiros?\s+\d+\s+(?:v[ií]deos?|reels?|clientes?|projetos?)/i
  },
  {
    id: 16,
    name: 'Pergunta Literal do Público',
    template: '"{Pergunta exatamente como mandam}" Eu recebo essa dúvida toda semana.',
    example: '"Vale a pena integrar a varanda ou sai caro demais?" Recebo essa pergunta toda semana.',
    onScreen: 'DÚVIDA DE TODA SEMANA',
    bestFor: 'Busca orgânica no Instagram (responde à pergunta exata que as pessoas digitam).',
    match: /^[^.!?]{6,110}\?|\brecebo\s+(?:essa\s+)?(?:pergunta|d[uú]vida)\s+toda\s+semana\b/i
  },
  {
    id: 17,
    name: 'Frente a Frente (A vs B)',
    template: '{Opção A} contra {Opção B}. Testei os dois e não deu nem empate.',
    example: 'Porcelanato polido contra acetinado na cozinha: na foto um ganha, na rotina real outro vence fácil.',
    onScreen: 'A  vs  B',
    bestFor: 'Comentários e debate (cada pessoa já tem preferência e quer defender).',
    match: /\b(?:vs\.?|versus|contra|ou)\b.*\b(?:melhor|vence|compensa|vale\s+mais)\b/i
  },
  {
    id: 18,
    name: 'Demo Direto na Ação',
    template: '{Começar já fazendo na tela.} Olha o que acontece quando ajusto isso.',
    example: 'Olha o que acontece com a luz dessa sala quando a gente gira o layout em 90 graus.',
    onScreen: 'OLHA O QUE ACONTECE',
    bestFor: 'Gravações de tela, planta, prancheta ou demonstração física imediata.',
    match: /^\s*(?:olha|veja|repara)\s+(?:o\s+que\s+acontece|como\s+fica|isso\s+aqui)/i
  },
  {
    id: 19,
    name: 'Prazo ou Mudança Real',
    template: '{Regra/cenário} mudou agora. Faça {ação} antes de {decisão}.',
    example: 'O crédito de reforma bateu recorde este mês, mas quem entra sem escopo paga mais caro na obra.',
    onScreen: 'ANTES DE DECIDIR',
    bestFor: 'Timing com notícias, novas leis, impostos ou janelas de mercado.',
    match: /\b(?:mudou|nova\s+regra|nova\s+lei|antes\s+de\s+(?:assinar|fechar|comprar|construir|reformar)|em\s+202\d)\b/i
  },
  {
    id: 20,
    name: 'Permissão (Tira Culpa)',
    template: 'Você não precisa de {o que todo mundo diz que precisa}. Você precisa de {o essencial}.',
    example: 'Você não precisa de móveis caríssimos para ter uma casa elegante. Precisa de proporção.',
    onScreen: 'NÃO PRECISA GASTAR MAIS',
    bestFor: 'Alívio imediato e altíssima taxa de salvamento.',
    match: /\b(?:voc[eê]|tu)\s+n[aã]o\s+precisa\s+de\b/i
  },
  {
    id: 21,
    name: 'Começo no Meio da Cena',
    template: '...e foi aí que {a virada inesperada aconteceu}.',
    example: '...e foi exatamente aí que o cliente percebeu que tinha comprado o imóvel errado.',
    onScreen: 'FOI AÍ QUE VIROU',
    bestFor: 'Histórias curtas e casos reais de atendimento.',
    match: /^\s*(?:\.\.\.|…|e\s+foi\s+(?:a[ií]|ent[aã]o)\s+que)\b/i
  },
  {
    id: 22,
    name: 'Inversão Contraintuitiva',
    template: '{Verdade aceita no piloto automático, invertida com argumento}.',
    example: 'Quanto mais cara a decoração da sala, pior costuma ser o conforto para morar.',
    onScreen: 'CONTRÁRIO DO QUE DIZEM',
    bestFor: 'Quebra de padrão e posicionamento autoral forte.',
    match: /\b(?:ao\s+contr[aá]rio\s+do\s+que|quanto\s+mais\s+.*\bpior|n[aã]o\s+[ée]\s+sobre\s+.*\b[ée]\s+sobre)\b/i
  },
  {
    id: 23,
    name: 'Estatística de Impacto',
    template: '{N}% de {grupo} {fato surpreendente com fonte}.',
    example: '820 mil imóveis ficaram sem luz em São Paulo hoje, e a maioria das casas novas não aguenta 2 horas sem ar.',
    onScreen: '820 MIL SEM LUZ',
    bestFor: 'Envios no Direct e conexão com notícias de hoje.',
    match: /^\s*\d[\d.,]*\s*(?:%|mil|milh[oõ]es|bilh[oõ]es)\b|\b\d[\d.,]*\s*%\s+d[eoa]s?\b/i
  },
  {
    id: 24,
    name: 'A Revelação de Objeto/Detalhe',
    template: 'Esse é o detalhe que resolve {problema comum}.',
    example: 'Esse detalhe de 15 centímetros no corredor resolve a bagunça da entrada inteira.',
    onScreen: 'ESSE DETALHE RESOLVE',
    bestFor: 'Mostrar algo físico, planta, detalhe técnico ou ferramenta.',
    match: /^\s*(?:esse|essa|este|esta)\s+(?:detalhe|pe[çc]a|ajuste|recurso|ferramenta)\b/i
  },
  {
    id: 25,
    name: 'Resultado de Terceiro (Caso Real)',
    template: 'Teve um {cliente/caso} que {resultado concreto} mudando {uma coisa}.',
    example: 'Teve um apartamento usado de 70m² em que só mudamos a abertura da cozinha e a família desistiu de se mudar.',
    onScreen: 'CASO REAL DE 70M²',
    bestFor: 'Prova social narrativa sem parecer propaganda.',
    match: /\b(?:teve\s+um|um\s+cliente|uma\s+obra|um\s+projeto\s+em\s+que)\b/i
  },
  {
    id: 26,
    name: 'O Superlativo Específico',
    template: 'O jeito mais {rápido/seguro/simples} de {objetivo} é {resposta concreta}.',
    example: 'O jeito mais seguro de não estourar a reforma é fechar o projeto executivo antes de chamar o pedreiro.',
    onScreen: 'O JEITO MAIS SEGURO',
    bestFor: 'Dicas diretas de 1 ideia só (desde que a segunda metade seja concreta, nunca vaga).',
    match: /\b(?:o\s+jeito\s+mais|a\s+forma\s+mais|o\s+crit[ée]rio\s+mais|a\s+decis[aã]o\s+mais)\b/i
  }
];

const PTBR_SLOP_REPLACEMENTS = [
  [/\bpulo do gato\b/gi, 'ajuste prático'],
  [/\bf[óo]rmula m[áa]gica\b/gi, 'atalho irreal'],
  [/\balavancar\b/gi, 'impulsionar'],
  [/\bmindset\b/gi, 'mentalidade'],
  [/\bdestravar\b/gi, 'resolver'],
  [/\bdisruptiv[oa]\b/gi, 'diferente'],
  [/\bsinergia\b/gi, 'sintonia'],
  [/\boutr[oó]ssim\b/gi, 'além disso'],
  [/\bhodiernamente\b/gi, 'hoje em dia'],
  [/\bvale salientar\b/gi, 'vale notar'],
  [/\bno cen[áa]rio atual\b/gi, 'hoje'],
  [/\bnesse sentido\b/gi, 'por isso'],
  [/\bpara finalizar com chave de ouro\b/gi, 'por fim'],
  [/\bna minha humilde opini[ãa]o\b/gi, 'na prática'],
  [/\bpare de rolar o feed\b/gi, 'presta atenção nisso'],
  [/\bno v[íi]deo de hoje\b/gi, 'agora'],
  [/\bhoje eu vim falar\b/gi, 'olha só'],
  [/\boi,?\s*gente,?\s*tudo bem\??/gi, ''],
  [/\bol[áa],?\s*pessoal[!,. ]*/gi, ''],
  [/\bcara,\s*/gi, '']
];

const INVISIBLE_UNICODE_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u034F]/g;

export function classifyHookFormula(hookText = '') {
  const txt = String(hookText || '').trim();
  if (!txt) return null;
  for (const formula of HOOK_FORMULAS) {
    if (formula.match && formula.match.test(txt)) {
      return formula;
    }
  }
  return null;
}

export function scoreHookPtBr(hookText = '') {
  const txt = String(hookText || '').trim();
  if (!txt) return { score: 0, label: 'Vazio', formula: null, notes: ['Escreva uma primeira frase forte.'] };

  let score = 58;
  const notes = [];
  const words = txt.split(/\s+/).filter(Boolean).length;
  const formula = classifyHookFormula(txt);

  if (formula) {
    score += 18;
    notes.push(`Fórmula detectada: #${formula.id} ${formula.name}`);
  } else {
    notes.push('Gancho livre (considere usar número, contraste ou situação específica).');
  }

  if (/\d/.test(txt)) {
    score += 10;
  } else {
    notes.push('Números concretos (R$, %, dias, medidas) aumentam a retenção inicial.');
  }

  if (words >= 5 && words <= 18) {
    score += 8;
  } else if (words > 24) {
    score -= 10;
    notes.push('Gancho longo para os primeiros 2s: tente abrir com uma frase mais direta.');
  }

  if (/^(?:oi|ol[áa]|bom dia|boa tarde|boa noite|tudo bem|hoje eu vim)/i.test(txt)) {
    score -= 35;
    notes.push('Penalidade grave: começa com saudação ou apresentação.');
  }

  if (/[?!]/.test(txt) || /não|nunca|pare|erro|segredo|ninguém/i.test(txt)) {
    score += 6;
  }

  score = Math.max(15, Math.min(98, score));
  const label = score >= 80 ? 'FORTE' : score >= 65 ? 'BOM' : 'FRACO';
  return { score, label, formula, notes };
}

export function humanizeTextPtBr(text = '', creatorForbiddenWords = '') {
  let out = String(text || '');
  const changes = [];

  const invMatches = out.match(INVISIBLE_UNICODE_REGEX);
  if (invMatches && invMatches.length) {
    out = out.replace(INVISIBLE_UNICODE_REGEX, '');
    changes.push(`${invMatches.length} caractere(s) invisível(is) removido(s)`);
  }

  const dashMatches = out.match(/[\u2014\u2013]/g);
  if (dashMatches && dashMatches.length) {
    // Em-dash / En-dash -> vírgula limpa (preservando espaço natural)
    out = out
      .replace(/\s*[\u2014\u2013]\s*/g, ', ')
      .replace(/,\s*,+/g, ',')
      .replace(/([.!?])\s*,/g, '$1');
    changes.push(`${dashMatches.length} travessão(ões)/meia-risca substituído(s)`);
  }

  // Normaliza aspas curvas para aspas retas
  if (/[“”‘’]/.test(out)) {
    out = out.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    changes.push('Aspas curvas normalizadas');
  }

  // Substitui clichês / jargões em PT-BR
  let slopHits = 0;
  for (const [rx, replacement] of PTBR_SLOP_REPLACEMENTS) {
    if (rx.test(out)) {
      slopHits++;
      out = out.replace(rx, replacement);
    }
  }
  if (slopHits > 0) {
    changes.push(`${slopHits} expressão(ões) artificial(is) ou proibida(s) limpa(s)`);
  }

  // Remove palavras proibidas personalizadas do criador se aparecerem isoladas
  const customForbidden = String(creatorForbiddenWords || '')
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);

  const remainingForbidden = customForbidden.filter((w) => out.toLowerCase().includes(w.toLowerCase()));

  // Limpa espaços duplos e quebras extras sem destruir parágrafos
  out = out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    text: out,
    changes,
    remainingForbidden
  };
}

export function detectHumanScorePtBr(text = '', creatorForbiddenWords = '') {
  const raw = String(text || '');
  const clean = raw.replace(/\[[^\]]+\]/g, ' ').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  if (!wordCount) {
    return {
      overall: 0,
      verdict: 'VAZIO',
      checks: { ritmo: 0, especificidade: 0, cliches: 0, assinatura: 0, voz: 0 },
      warnings: ['Escreva ou gere um roteiro para avaliar a naturalidade.']
    };
  }

  const warnings = [];

  // 1. Ritmo (variação saudável de tamanho de frases em fala corrida PT-BR)
  const sentences = clean.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 2);
  let ritmo = 86;
  if (sentences.length >= 3) {
    const lens = sentences.map((s) => s.split(/\s+/).length);
    const avg = lens.reduce((a, b) => a + b, 0) / lens.length;
    const variance = lens.reduce((a, b) => a + Math.pow(b - avg, 2), 0) / lens.length;
    const std = Math.sqrt(variance);
    if (std < 2.2) {
      ritmo = 64;
      warnings.push('Frases com tamanhos muito parecidos. Varie entre frases médias e curtas na fala.');
    } else if (std >= 4) {
      ritmo = 94;
    }
  }

  // 2. Especificidade (números, valores, medidas, exemplos concretos)
  const concreteHits = (clean.match(/\d+|r\$|%|metros?|m²|horas?|minutos?|dias?|anos?|semanas?|por exemplo|na pr[áa]tica/gi) || []).length;
  const especificidade = Math.min(98, 60 + concreteHits * 11);
  if (concreteHits === 0) {
    warnings.push('Inclua pelo menos 1 número ou exemplo concreto ("por exemplo", medida, prazo ou valor).');
  }

  // 3. Clichês & Palavras Proibidas
  const slopWords = [
    'pulo do gato', 'fórmula mágica', 'alavancar', 'mindset', 'destravar',
    'disruptivo', 'sinergia', 'outrossim', 'hodiernamente', 'oi gente', 'tudo bem'
  ];
  const customForbidden = String(creatorForbiddenWords || '')
    .split(/[,;\n]/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 3);
  const allForbidden = Array.from(new Set([...slopWords, ...customForbidden]));
  const lower = clean.toLowerCase();
  const foundForbidden = allForbidden.filter((w) => lower.includes(w));
  const cliches = Math.max(20, 100 - foundForbidden.length * 22);
  if (foundForbidden.length) {
    warnings.push(`Termos proibidos/artificiais detectados: ${foundForbidden.slice(0, 5).join(', ')}`);
  }

  // 4. Assinatura digital (travessões U+2014 / U+2013 e caracteres invisíveis)
  const badChars = (raw.match(/[\u2014\u2013\u200B-\u200F\uFEFF\u00AD]/g) || []).length;
  const assinatura = Math.max(25, 100 - badChars * 25);
  if (badChars > 0) {
    warnings.push(`Encontrados ${badChars} travessão(ões) ou caractere(s) invisível(is). Clique em Humanizar.`);
  }

  // 5. Voz conversacional PT-BR
  let voz = 82;
  const convHits = (clean.match(/\b(você|tu|olha|repara|na prática|eu|a gente|tá|pra|porque|só que)\b/gi) || []).length;
  voz = Math.min(98, 66 + Math.min(32, convHits * 4));
  if (/^(?:oi|ol[áa]|bom dia|hoje eu vim)/i.test(clean)) {
    voz -= 25;
    warnings.push('Começa com saudação/introdução, derrubando a retenção dos 2s iniciais.');
  }

  const scores = [ritmo, especificidade, cliches, assinatura, voz];
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const minScore = Math.min(...scores);
  const overall = Math.round(mean * 0.65 + minScore * 0.35);
  const verdict = overall >= 75 && minScore >= 60 ? 'APROVADO (HUMANO)' : overall >= 60 ? 'REVISAR' : 'ARTIFICIAL';

  return {
    overall,
    verdict,
    checks: { ritmo, especificidade, cliches, assinatura, voz },
    warnings
  };
}

export function stripScriptForTeleprompter(scriptText = '') {
  return String(scriptText || '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[\u2014\u2013]/g, ', ')
    .replace(/,\s*,+/g, ',')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^\s*[\r\n]+/gm, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Beat Timer opcional: serve apenas como referência visual de tempo por bloco,
 * sem punir nem forçar reescrita picotada do texto em português.
 */
export function analyzeBeatsOptional(scriptText = '') {
  const raw = String(scriptText || '').trim();
  if (!raw) return { totalWords: 0, totalSeconds: 0, blocks: [] };

  const blocks = [];
  const blockRegex = /\[([^\]]+)\]\s*([\s\S]*?)(?=\n\[|$)/g;
  let m;
  while ((m = blockRegex.exec(raw)) !== null) {
    const label = m[1].trim();
    const content = m[2].replace(/\[[^\]]*\]/g, '').trim();
    const words = content ? content.split(/\s+/).filter(Boolean).length : 0;
    const secs = Math.round(words / 2.3);
    blocks.push({ label, words, secs });
  }

  const clean = stripScriptForTeleprompter(raw);
  const totalWords = clean ? clean.split(/\s+/).filter(Boolean).length : 0;
  const totalSeconds = Math.round(totalWords / 2.3);
  return { totalWords, totalSeconds, blocks };
}

export function lintCaptionPtBr(captionText = '', { job = 'A', keywords = '' } = {}) {
  const raw = String(captionText || '').trim();
  const lines = raw ? raw.split(/\r?\n/) : [];
  const firstLine = (lines[0] || '').trim();
  const visible125 = raw.slice(0, 125);
  const hashtags = raw.match(/#[\p{L}\p{N}_]+/gu) || [];
  const bannedTags = hashtags.filter((t) => /^#(?:viral|fyp|foryou|explorepage|reelsviral|reelsinstagram|trending)$/i.test(t));
  const hasUrl = /https?:\/\/|www\./i.test(raw);
  const hasGreetingStart = /^(?:oi|ol[áa]|bom dia|boa tarde|boa noite|tudo bem)/i.test(firstLine);
  const hasHashOrEmojiStart = /^(?:#|[\u{1F300}-\u{1FAFF}])/u.test(firstLine);

  const ctaMatches = [];
  if (/\bcoment[ae]\b/i.test(raw)) ctaMatches.push('Comentar');
  if (/\bsalv[ae]\b/i.test(raw)) ctaMatches.push('Salvar');
  if (/\b(?:manda|envi[ae]|compartilh[ae])\b/i.test(raw)) ctaMatches.push('Enviar/Compartilhar');
  if (/\b(?:me\s+chama\s+no\s+direct|manda\s+direct|direct)\b/i.test(raw)) ctaMatches.push('Direct');
  if (/\b(?:clique|link\s+na\s+bio|acesse\s+a\s+bio)\b/i.test(raw)) ctaMatches.push('Link na Bio');

  const kwList = String(keywords || '')
    .split(/[,;\n]/)
    .map((k) => k.trim())
    .filter(Boolean);
  const matchedKeywords = kwList.filter((k) => raw.toLowerCase().includes(k.toLowerCase()));

  const issues = [];
  const passes = [];

  if (!raw) {
    return {
      status: 'VAZIO',
      visible125: '',
      firstLineLen: 0,
      hashtagCount: 0,
      ctaMatches: [],
      matchedKeywords: [],
      issues: ['Gere ou digite uma legenda para validar.'],
      passes: []
    };
  }

  if (firstLine.length > 0 && firstLine.length <= 125) {
    passes.push(`1ª linha visível antes do "... mais" (${firstLine.length}/125 chars).`);
  } else {
    issues.push(`1ª linha tem ${firstLine.length} chars (ideal até 125 para não cortar no feed).`);
  }

  if (hasGreetingStart) issues.push('Evite saudação na 1ª linha ("oi/olá/tudo bem").');
  if (hasHashOrEmojiStart) issues.push('Não comece a legenda com #hashtag nem emoji.');
  if (hasUrl) issues.push('Links não são clicáveis na legenda: mova para bio, 1º comentário ou Direct.');
  else passes.push('Sem links mortos no corpo da legenda.');

  if (ctaMatches.length === 1) {
    passes.push(`1 CTA claro (${ctaMatches[0]}).`);
  } else if (ctaMatches.length === 0) {
    issues.push('Inclua 1 CTA claro (comentar palavra-chave, salvar ou enviar).');
  } else {
    issues.push(`Múltiplos CTAs detectados (${ctaMatches.join(' + ')}). Escolha apenas 1 ação principal.`);
  }

  if (hashtags.length >= 3 && hashtags.length <= 5) {
    passes.push(`${hashtags.length} hashtags específicas (faixa ideal 3 a 5).`);
  } else if (hashtags.length > 5) {
    issues.push(`Excesso de hashtags (${hashtags.length}). O Instagram limita/recomenda 3 a 5.`);
  } else if (hashtags.length > 0) {
    issues.push(`Apenas ${hashtags.length} hashtag(s). Recomendado usar 3 a 5 específicas do nicho.`);
  } else {
    issues.push('Adicione 3 a 5 hashtags específicas no rodapé.');
  }

  if (bannedTags.length) {
    issues.push(`Remova tags genéricas proibidas: ${bannedTags.join(', ')}.`);
  }

  if (kwList.length) {
    if (matchedKeywords.length >= Math.min(2, kwList.length)) {
      passes.push(`SEO orgânico ok (${matchedKeywords.length}/${kwList.length} termos no texto).`);
    } else {
      issues.push(`Termos de busca ausentes: ${kwList.filter((k) => !matchedKeywords.includes(k)).join(', ')}.`);
    }
  }

  return {
    status: issues.length === 0 ? 'PRONTO' : issues.length <= 2 ? 'AJUSTAR' : 'REVISAR',
    job,
    visible125,
    firstLineLen: firstLine.length,
    hashtagCount: hashtags.length,
    ctaMatches,
    matchedKeywords,
    issues,
    passes
  };
}

function drawSlideRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapSlideText(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Renderiza um slide 1080x1350 (4:5) pronto para exportar como PNG no Carrossel IG.
 */
export function renderCarouselSlideCanvas(canvas, {
  title = '',
  body = '',
  slideIndex = 0,
  totalSlides = 5,
  handle = '@brunoperez.arq',
  accentColor = '#5E5CE6',
  theme = 'light',
  isCover = false,
  isCta = false
} = {}) {
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const isDark = theme === 'dark';

  // Background
  ctx.fillStyle = isDark ? '#0B0B0F' : '#F6F6F9';
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.85, H * 0.15, 20, W * 0.85, H * 0.15, 680);
  glow.addColorStop(0, isDark ? 'rgba(139, 92, 246, 0.22)' : 'rgba(94, 92, 230, 0.14)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Inner glass card
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.84)';
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(29,29,31,0.08)';
  ctx.lineWidth = 3;
  drawSlideRoundedRect(ctx, 64, 72, W - 128, H - 144, 44);
  ctx.fill();
  ctx.stroke();

  // Top meta bar
  ctx.fillStyle = accentColor || '#5E5CE6';
  drawSlideRoundedRect(ctx, 118, 128, 130, 44, 22);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isCover ? 'CAPA' : isCta ? 'PRÓXIMO PASSO' : `${slideIndex + 1} / ${totalSlides}`, 183, 151);

  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(29,29,31,0.55)';
  ctx.font = '600 24px Inter, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(handle || '@perfil', W - 118, 151);

  // Title
  const maxW = W - 236;
  ctx.fillStyle = isDark ? '#F5F5F7' : '#1D1D1F';
  const titleSize = isCover ? 74 : 58;
  ctx.font = `800 ${titleSize}px Inter, -apple-system, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const titleLines = wrapSlideText(ctx, title || 'Título do slide', maxW).slice(0, 5);
  let y = isCover ? 340 : 270;
  const titleLH = titleSize * 1.18;
  titleLines.forEach((line) => {
    ctx.fillText(line, 118, y);
    y += titleLH;
  });

  // Accent bar
  y += 22;
  ctx.fillStyle = accentColor || '#5E5CE6';
  drawSlideRoundedRect(ctx, 118, y, 88, 8, 4);
  ctx.fill();
  y += 44;

  // Body
  if (body) {
    ctx.fillStyle = isDark ? 'rgba(245,245,247,0.82)' : 'rgba(29,29,31,0.78)';
    const bodySize = isCover ? 34 : 38;
    ctx.font = `500 ${bodySize}px Inter, -apple-system, sans-serif`;
    const bodyLines = wrapSlideText(ctx, body, maxW).slice(0, 10);
    const bodyLH = bodySize * 1.42;
    bodyLines.forEach((line) => {
      ctx.fillText(line, 118, y);
      y += bodyLH;
    });
  }

  // Footer cue
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.48)' : 'rgba(29,29,31,0.48)';
  ctx.font = '600 24px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(isCta ? 'Salve ou envie para quem precisa' : 'Deslize para o lado →', 118, H - 128);

  return canvas.toDataURL('image/png');
}
