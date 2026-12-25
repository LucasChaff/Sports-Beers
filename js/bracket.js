// ══════════════════════════════════════════════════
// BRACKET
// ══════════════════════════════════════════════════

// Shortens team name for bracket display (max ~12 chars)
function shortTeamName(name) {
  const map = {
    'boston celtics':'Celtics','brooklyn nets':'Nets','new york knicks':'Knicks',
    'philadelphia 76ers':'Sixers','toronto raptors':'Raptors','chicago bulls':'Bulls',
    'cleveland cavaliers':'Cavaliers','detroit pistons':'Pistons','indiana pacers':'Pacers',
    'milwaukee bucks':'Bucks','atlanta hawks':'Hawks','charlotte hornets':'Hornets',
    'miami heat':'Heat','orlando magic':'Magic','washington wizards':'Wizards',
    'denver nuggets':'Nuggets','minnesota timberwolves':'T-Wolves','oklahoma city thunder':'Thunder',
    'portland trail blazers':'Blazers','utah jazz':'Jazz','golden state warriors':'Warriors',
    'los angeles clippers':'Clippers','los angeles lakers':'Lakers','phoenix suns':'Suns',
    'sacramento kings':'Kings','dallas mavericks':'Mavs','houston rockets':'Rockets',
    'memphis grizzlies':'Grizzlies','new orleans pelicans':'Pelicans','san antonio spurs':'Spurs',
  };
  return map[name.toLowerCase()] || name.split(' ').pop();
}

function bkTeamRow(name, score, isWinner, isLoser, isHome, seed) {
  const logo = teamLogo(name);
  const cls = isWinner ? 'winner' : isLoser ? 'loser' : '';
  const scoreCls = isWinner ? 'bk-score winning' : 'bk-score';
  const homeDot = (isHome && name !== 'À déterminer') ? `<span title="Avantage du terrain" style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#e53e3e;margin-left:5px;flex-shrink:0"></span>` : '';
  return `<div class="bk-team ${cls}" style="display:flex;align-items:center">
    ${logo
      ? `<img class="bk-logo" src="${logo}" alt="" onerror="this.style.display='none'">`
      : `<div class="bk-logo-placeholder">🏀</div>`}
    <span class="bk-team-name">${name === 'À déterminer' ? 'À déterminer' : shortTeamName(name)}</span>
    ${homeDot}
    ${score !== null ? `<span class="${scoreCls}">${score}</span>` : ''}
  </div>`;
}

function bkMatchCard(series) {
  if (!series) {
    return `<div class="bk-tbd"><div class="bk-tbd-text">À déterminer</div></div>`;
  }

  const games = state.games[series.id] || [];
  const finishedGames = games.filter(g => g.status === 'finished');

  // Count wins per team
  let score1 = 0, score2 = 0;
  finishedGames.forEach(g => {
    if (g.winner === series.team1) score1++;
    else if (g.winner === series.team2) score2++;
  });

  const isFinished = series.status === 'finished';
  const hasStarted = isLocked(series);
  const isLive = !isFinished && hasStarted;

  const w = series.series_winner;
  const t1Win = isFinished && w === series.team1;
  const t1Lose = isFinished && w === series.team2;
  const t2Win = isFinished && w === series.team2;
  const t2Lose = isFinished && w === series.team1;

  let footer = '';
  if (isFinished) {
    footer = `<div class="bk-match-footer">✓ Terminé</div>`;
  } else if (isLive) {
    // Chercher un score live ESPN pour cette série
    const liveScore = state.liveScores[series.id];
    if (liveScore) {
      const ls1 = liveScore.team1Score;
      const ls2 = liveScore.team2Score;
      const lsLabel = liveScore.periodLabel || '';
      const lsClock = liveScore.clock || '';
      footer = `<div class="bk-match-footer live-dot" style="padding:5px 8px;line-height:1.4">
        <span style="font-family:'DM Mono',monospace;font-size:10px;font-weight:600;letter-spacing:0.02em;color:var(--amber)">${ls1} – ${ls2}</span>
        <span style="color:var(--muted);font-size:9px;margin-left:4px">${lsLabel}${lsClock ? ' ' + lsClock : ''}</span>
      </div>`;
    } else {
      footer = `<div class="bk-match-footer live-dot">En cours</div>`;
    }
  } else if (series.start_time) {
    const d = new Date(series.start_time);
    const label = d.toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
    footer = `<div class="bk-match-footer">↗ ${label}</div>`;
  } else {
    footer = `<div class="bk-match-footer">À venir</div>`;
  }

  const showScore = isFinished || isLive;
  const s1 = showScore ? score1 : null;
  const s2 = showScore ? score2 : null;
  const clickable = finishedGames.length > 0;

  // Home advantage: team with lowest seed
  const seed1 = series.team1_seed ?? null;
  const seed2 = series.team2_seed ?? null;
  const home1 = (seed1 != null && seed2 != null) ? seed1 < seed2 : true;
  const home2 = !home1;

  // footer est déjà une div complète — on l'identifie via un wrapper
  return `<div class="bk-match ${isFinished ? 'finished' : isLive ? 'live' : ''}${clickable ? ' bk-match-clickable' : ''}"
    ${clickable ? `onclick="openSeriesStats('${series.id}','${series.team1}','${series.team2}')" title="Voir les stats ESPN"` : ''}>
    ${bkTeamRow(series.team1, s1, t1Win, t1Lose, home1, seed1)}
    ${bkTeamRow(series.team2, s2, t2Win, t2Lose, home2, seed2)}
    <span id="bk-footer-${series.id}">${footer}</span>
  </div>`;
}

function getSeriesByRoundConf(round, conf) {
  return state.series.filter(s =>
    s.round === round &&
    (conf === null || s.conference === conf || s.conference === '—')
  );
}

// Returns the series that produced a given winner (to chain bracket rounds)
function getNextSeries(winner, round) {
  if (!winner) return null;
  return state.series.find(s => s.round === round && (s.team1 === winner || s.team2 === winner)) || null;
}

function renderBracket() {
  // Gather series by round
  const r1East = state.series.filter(s => s.round === 'Premier tour' && s.conference === 'Est');
  const r1West = state.series.filter(s => s.round === 'Premier tour' && s.conference === 'Ouest');
  const sfEast = state.series.filter(s => s.round === 'Demi-finales' && s.conference === 'Est');
  const sfWest = state.series.filter(s => s.round === 'Demi-finales' && s.conference === 'Ouest');
  const cfEast = state.series.filter(s => s.round === 'Finales de conférence' && s.conference === 'Est');
  const cfWest = state.series.filter(s => s.round === 'Finales de conférence' && s.conference === 'Ouest');
  const finals = state.series.find(s => s.round === 'Finales NBA') || null;

  // Pad arrays to expected size with nulls
  const pad = (arr, n) => [...arr, ...Array(Math.max(0, n - arr.length)).fill(null)];

  // Tri par bracket_position (0-indexé) — préserve la position verticale ESPN
  const sortByPos = arr => [...arr].sort((a, b) => (a?.bracket_position ?? 999) - (b?.bracket_position ?? 999));

  const e1  = pad(sortByPos(r1East), 4);
  const w1  = pad(sortByPos(r1West), 4);
  const esf = pad(sortByPos(sfEast), 2);
  const wsf = pad(sortByPos(sfWest), 2);
  const ecf = pad(cfEast, 1);
  const wcf = pad(cfWest, 1);

  // Champion
  const champion = finals?.series_winner || null;

  // ── Build columns ────────────────────────────────────────────────
  // We render: EastR1 | EastSF | EastCF | Finals+Trophy | WestCF | WestSF | WestR1

  function col(seriesArr, label, justify='center') {
    const cards = seriesArr.map(s => bkMatchCard(s));
    // Space cards evenly
    const gaps = seriesArr.length;
    return `<div class="bracket-round">
      <div class="bracket-round-label">${label}</div>
      <div style="display:flex;flex-direction:column;gap:${gaps<=2?'32px':gaps<=4?'12px':'8px'};justify-content:${justify}">
        ${cards.join('')}
      </div>
    </div>`;
  }

  // Trophy column
  const trophyCol = champion ? `
    <div class="bracket-round" style="display:flex;flex-direction:column;align-items:center;justify-content:center">
      <div class="bracket-round-label">Champion</div>
      <div class="bk-trophy">
        <div class="bk-trophy-icon">🏆</div>
        <div class="bk-trophy-name">${shortTeamName(champion)}</div>
        <div class="bk-trophy-sub">Champions NBA 2026</div>
      </div>
    </div>` : '';

  // Empty state
  if (!state.series.length) {
    return `<div class="empty"><span class="empty-icon">🗂</span>Aucune série configurée.<br>L'admin peut les ajouter depuis l'onglet Séries.</div>`;
  }

  return `
    <div style="padding:0 0 8px">
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:6px;flex-wrap:wrap">
        <div class="bracket-hint" style="margin-bottom:0">← Fais défiler horizontalement →</div>
        <div style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--muted)">
          <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#e53e3e;flex-shrink:0"></span>
          Avantage du terrain
        </div>
      </div>
      <div class="bracket-wrap">
        <div class="bracket-scroll">
          ${col(w1,   'Ouest — 1er tour')}
          ${col(wsf,  'Demi-finales Ouest')}
          ${col(wcf,  'Finale de conf Ouest')}
          ${col([finals], 'Finales NBA')}
          ${champion ? trophyCol : ''}
          ${col(ecf,  'Finale de conf Est')}
          ${col(esf,  'Demi-finales Est')}
          ${col(e1,   'Est — 1er tour')}
        </div>
      </div>
    </div>
  `;
}

// ══════════════════════════════════════════════════
// NBA TEAM LOGOS (ESPN CDN)
// ══════════════════════════════════════════════════
const NBA_LOGOS = {
  // Atlantic
  'boston celtics':'bos','brooklyn nets':'bkn','new york knicks':'ny',
  'philadelphia 76ers':'phi','toronto raptors':'tor',
  // Central
  'chicago bulls':'chi','cleveland cavaliers':'cle','detroit pistons':'det',
  'indiana pacers':'ind','milwaukee bucks':'mil',
  // Southeast
  'atlanta hawks':'atl','charlotte hornets':'cha','miami heat':'mia',
  'orlando magic':'orl','washington wizards':'wsh',
  // Northwest
  'denver nuggets':'den','minnesota timberwolves':'min','oklahoma city thunder':'okc',
  'portland trail blazers':'por','utah jazz':'utah',
  // Pacific
  'golden state warriors':'gs','los angeles clippers':'lac','los angeles lakers':'lal',
  'phoenix suns':'phx','sacramento kings':'sac',
  // Southwest
  'dallas mavericks':'dal','houston rockets':'hou','memphis grizzlies':'mem',
  'new orleans pelicans':'no','san antonio spurs':'sa',
  // Short aliases (in case admin uses abbreviated names)
  'celtics':'bos','nets':'bkn','knicks':'ny','76ers':'phi','sixers':'phi','raptors':'tor',
  'bulls':'chi','cavaliers':'cle','cavs':'cle','pistons':'det','pacers':'ind','bucks':'mil',
  'hawks':'atl','hornets':'cha','heat':'mia','magic':'orl','wizards':'wsh',
  'nuggets':'den','timberwolves':'min','wolves':'min','thunder':'okc','trail blazers':'por',
  'blazers':'por','jazz':'utah',
  'warriors':'gs','gsw':'gs','clippers':'lac','lakers':'lal','suns':'phx','kings':'sac',
  'mavericks':'dal','mavs':'dal','rockets':'hou','grizzlies':'mem','grizz':'mem',
  'pelicans':'no','spurs':'sa',
};

function teamLogo(name) {
  const key = (name||'').toLowerCase().trim();
  const code = NBA_LOGOS[key];
  if (!code) return null;
  return `https://a.espncdn.com/i/teamlogos/nba/500/${code}.png`;
}

function vsTeamHTML(name, alignRight=false, seed=null) {
  const logo = teamLogo(name);
  return `<div class="vs-team${alignRight?' right':''}">
    ${logo
      ? `<img class="vs-team-logo" src="${logo}" alt="${name}" onerror="this.style.display='none'">`
      : ''}
    <div class="vs-team-name">${name}</div>
    ${seed != null ? `<div style="font-size:10px;color:var(--muted);font-family:'DM Mono',monospace;margin-top:2px">#${seed}</div>` : ''}
  </div>`;
}



