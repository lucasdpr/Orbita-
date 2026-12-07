// ============================================================
//  ÓRBITA — configuração editável. Mexa só aqui para atualizar o site.
// ============================================================
window.ORBITA = {
  // Saudação do topo (troque por "Bem-vindes à", "Bem-vinda à" etc. se preferir).
  welcome: "Bem-vindo à",
  // Som tocado quando a pessoa clica em "Entrar" na tela de boas-vindas (troque o arquivo em assets/ se quiser).
  welcomeSound: "assets/bem-vindo.m4a",
  invite: "https://discord.gg/aD2ArYSsm4",
  // Meta de impulsos mostrada na barra de "Apoiadores" (a contagem atual vem do Discord). Atualize quando a meta mudar.
  boostGoal: 33,
  // Texto do convite na seção "Tripulações" (os grupos vêm sozinhos do Discord: cargos com 【TRP】).
  // Líder de cada tripulação (nome da tripulação -> nome no Discord). Aparece com coroa no site.
  // Tripulações escondidas do site (o cargo continua no Discord). Para voltar a mostrar, tire o nome daqui.
  crewHidden: ["Saturn"],
  // ID da conta do Discord de quem aparece no site pelo nome (Hall da Fama, vencedores, líderes).
  // Com o ID, a foto continua aparecendo mesmo se a pessoa trocar de nome no Discord.
  // (Discord: Configurações > Avançado > Modo desenvolvedor; depois clique com o direito na pessoa > Copiar ID)
  ids: { "Fim de festa": "772480228835852288" },
  // Título dos cargos só de ícone que não têm um cargo "par" com nome no Discord.
  iconTitles: { "💻": "Desenvolvedor", "🌙": "Dama da Lua" },
  crewLeaders: { "Os Acafeinados": "elcafezin", "404 Galaxy": "fim de festa" },
  // Miss Órbita: preencha UM dos dois para mostrar o pagamento da taxa (R$ 5) na página /miss.
  // Use link do LivePix ou chave Pix ALEATÓRIA (não coloque telefone, CPF ou e-mail pessoal).
  miss: { payUrl: "", pixKey: "" },
  crewCta: "💎 Quer criar a sua tripulação? Vire VIP e fale com a staff!",
  members: 1300,

  // Música de fundo: trilha original da Órbita (arquivo próprio, em loop). volume de 0 a 1.
  music: { src: "assets/orbita-tema.mp3", title: "Órbita — tema ambiente", volume: 0.4 },

  // Próximos eventos. date: AAAA-MM-DDTHH:MM (horário de Brasília). Deixe [] se não houver nenhum agendado.
  // Sem "date" o card mostra "Data a confirmar". Quando souber, use date: "AAAA-MM-DDTHH:MM" para ligar a contagem regressiva.
  events: [
    { title: "Natal da Órbita", emoji: "🎄", tag: "Temático", desc: "Dezembro: o Natal da Órbita! Data e detalhes no #eventos." },
    { title: "Bingo", emoji: "🎱", tag: "Jogos", desc: "Dezembro: bingo na call com a galera. Data no #eventos." },
    { title: "Tower Parkour", emoji: "🧗", tag: "Jogos", desc: "Janeiro: desafio de Tower Parkour! Data no #eventos." }
  ],

  // Eventos que já aconteceram. "winner" (opcional) destaca quem ganhou. "sort" (AAAA-MM-DD) define a ordem; "when" é o texto mostrado.
  // Sem "sort" o evento vai para o fim da lista, marcado como "data a confirmar".
  // Calendário anual (seção "Calendário da Órbita" do site). Cada mês: lista de [emoji, nome]. Mês vazio aparece como "a definir".
  calendar: [
    [["🐲", "Ano Novo Chinês"], ["🧗", "Tower Parkour"]],
    [["🎭", "Carnaval"]],
    [["☘️", "St. Patrick's Day"]],
    [["🐰", "Páscoa"]],
    [["🌼", "Camélias da Abolição"]],
    [["💞", "Dia dos Namorados"], ["🏳️‍🌈", "Mês do Orgulho"]],
    [["🎂", "Aniversário da Órbita"]],
    [["🎨", "Concurso de Desenho"]],
    [["🇧🇷", "Independência do Brasil"], ["💛", "Setembro Amarelo"]],
    [["👻", "Halloween"], ["🌸", "Outubro Rosa"]],
    [],
    [["🎅", "Natal"], ["🎱", "Bingo"], ["👑", "Miss Órbita"], ["🎆", "Ano Novo"]]
  ],

  past: [
    { title: "Copa do Mundo", winner: "Fim de festa", emoji: "⚽", tag: "Esportes", sort: "2026-06-11", when: "Jun/2026", desc: "Evento da Copa do Mundo com a comunidade." },
    { title: "Dia dos Namorados", emoji: "💘", tag: "Temático", sort: "2026-06-12", when: "Jun/2026", desc: "Evento de Dia dos Namorados no servidor." },
    { title: "Halloween", role: "Hocus Pocus", trophy: "Pumpkin", winner: "Henri", emoji: "🎃", tag: "Temático", sort: "2026-10-31", when: "Out/2026", desc: "Evento de Halloween do servidor, com canal próprio (#halloween-evento)." },
    { title: "Bedwars", winner: "Stan", emoji: "⛏️", tag: "Jogos", sort: "2026-10-31T12", when: "Sáb, 31/out/2026", desc: "Evento de Bedwars com a comunidade." },
    { title: "Camélias da Abolição", emoji: "🌼", tag: "Temático", sort: "2026-05-13", when: "Mai/2026", desc: "Evento temático das Camélias da Abolição." },
    { title: "Mês do Orgulho", emoji: "🌈", tag: "Temático", sort: "2026-06-01", when: "Jun/2026", desc: "Evento do Mês do Orgulho LGBTQIAPN+ na Órbita." },
    { title: "Portador da Estrela", emoji: "🌟", tag: "Evento", desc: "Evento Portador da Estrela." },
    { title: "Família Maximoff", emoji: "💥", tag: "Evento", desc: "Evento Família Maximoff." },
    { title: "Mudae", emoji: "🎲", tag: "Mudae", sort: "2026-09-15", when: "Set/2026", desc: "Evento de Mudae com a comunidade." }
  ],

  // Equipe de staff (ordem em que aparece no site)
  staff: ["Elcafezin", "Viktor", "Stan", "Dogigma"],

  // Hall da Fama (exemplo — troque pelos reais)
  // Hall da Fama: "iconRole" liga o card a um cargo só de ícone do Discord (ex.: 【💻】). Quem tiver o cargo aparece aqui.
  hall: [
    { name: "Soninho", role: "Fundador", emoji: "👽" },
    { name: "Henri", role: "GOAT", emoji: "🐐" },
    { name: "Fim de festa", role: "Desenvolvedor", emoji: "💻", iconRole: "💻" }
  ]
};
