// ══════════════════════════════════════════════════
// ESPN GAME STATS
// ══════════════════════════════════════════════════

// Cache en mémoire : espnEventId → parsed stats
const _espnStatsCache = {};
// Cache séries : seriesId → [{ gameNumber, espnId }]
const _espnSeriesCache = {};

// Mapping surnom → abbreviation ESPN (pour matcher les équipes dans le scoreboard)
const ESPN_ABBREV = {
  'celtics':'BOS','nets':'BKN','knicks':'NY','76ers':'PHI','sixers':'PHI','raptors':'TOR',
  'bulls':'CHI','cavaliers':'CLE','cavs':'CLE','pistons':'DET','pacers':'IND','bucks':'MIL',
  'hawks':'ATL','hornets':'CHA','heat':'MIA','magic':'ORL','wizards':'WSH',
  'nuggets':'DEN','timberwolves':'MIN','wolves':'MIN','thunder':'OKC','trail blazers':'POR',
  'blazers':'POR','jazz':'UTA',
  'warriors':'GS','gsw':'GS','clippers':'LAC','lakers':'LAL','suns':'PHX','kings':'SAC',
  'mavericks':'DAL','mavs':'DAL','rockets':'HOU','grizzlies':'MEM','grizz':'MEM',
  'pelicans':'NO','spurs':'SA',
  // full names
  'boston celtics':'BOS','brooklyn nets':'BKN','new york knicks':'NY',
  'philadelphia 76ers':'PHI','toronto raptors':'TOR','chicago bulls':'CHI',
  'cleveland cavaliers':'CLE','detroit pistons':'DET','indiana pacers':'IND',
  'milwaukee bucks':'MIL','atlanta hawks':'ATL','charlotte hornets':'CHA',
  'miami heat':'MIA','orlando magic':'ORL','washington wizards':'WSH',
  'denver nuggets':'DEN','minnesota timberwolves':'MIN','oklahoma city thunder':'OKC',
  'portland trail blazers':'POR','utah jazz':'UTA','golden state warriors':'GS',
  'los angeles clippers':'LAC','los angeles lakers':'LAL','phoenix suns':'PHX',
  'sacramento kings':'SAC','dallas mavericks':'DAL','houston rockets':'HOU',
  'memphis grizzlies':'MEM','new orleans pelicans':'NO','san antonio spurs':'SA',
};

function espnAbbrev(teamName) {
  return ESPN_ABBREV[(teamName||'').toLowerCase().trim()] || null;
}

async function findEspnEventsForSeries(seriesId, team1, team2, seriesStartTime) {
  if (_espnSeriesCache[seriesId]) return _espnSeriesCache[seriesId];

  if (!seriesStartTime) return [];

  const abbr1 = espnAbbrev(team1);
  const abbr2 = espnAbbrev(team2);
  if (!abbr1 || !abbr2) return [];

  const finishedGames = (state.games[seriesId] || []).filter(g => g.status === 'finished');
  if (!finishedGames.length) return [];

  const startD = new Date(seriesStartTime);
  const endD = new Date(startD.getTime() + 42 * 86400000);

  const fmt = d => d.getFullYear().toString()
    + String(d.getMonth()+1).padStart(2,'0')
    + String(d.getDate()).padStart(2,'0');

  const matched = [];
  const seen = new Set();

  // ESPN accepte une plage de dates : dates=YYYYMMDD-YYYYMMDD (max ~20 jours par requête)
  // On découpe en tranches de 14 jours pour rester dans les limites
  const chunkDays = 14;
  const cursor = new Date(startD);
  cursor.setDate(cursor.getDate() - 1); // J-1 pour absorber les décalages TZ

  while (cursor < endD) {
    const from = new Date(cursor);
    const to = new Date(Math.min(cursor.getTime() + chunkDays * 86400000, endD.getTime()));
    const rangeStr = `${fmt(from)}-${fmt(to)}`;

    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${rangeStr}&limit=100`);
      if (res.ok) {
        const data = await res.json();
        const allAbbrs = new Set();
        for (const ev of (data.events || [])) {
          if (seen.has(ev.id)) continue;
          const comp = ev.competitions?.[0];
          if (!comp) continue;
          const abbrs = (comp.competitors || []).map(c => (c.team?.abbreviation || '').toUpperCase());
          abbrs.forEach(a => allAbbrs.add(a));
          if (abbrs.includes(abbr1.toUpperCase()) && abbrs.includes(abbr2.toUpperCase())) {
            const evDate = ev.date ? new Date(ev.date) : null;
            if (evDate) {
              seen.add(ev.id);
              matched.push({ date: evDate, espnId: ev.id });
            }
          }
        }
        // Log de debug : affiche les abbréviations trouvées si aucun match matché
        if (!matched.length) {
          _autoSyncLog.push({ ok:false, warn:true, msg:`⚠ ${team1} vs ${team2} — ESPN plage ${rangeStr} : ${data.events?.length||0} matchs NBA, abréviations : ${[...allAbbrs].join(', ')||'aucune'} (cherche ${abbr1} et ${abbr2})` });
        }
      }
    } catch(e) {
      _autoSyncLog.push({ ok:false, warn:false, msg:`✗ ${team1} vs ${team2} — Erreur fetch ESPN plage ${rangeStr} : ${e.message}` });
    }

    cursor.setUTCDate(cursor.getUTCDate() + chunkDays + 1);
  }

  matched.sort((a,b) => a.date - b.date);
  const sortedGames = [...finishedGames].sort((a,b) => a.game_number - b.game_number);

  const result = sortedGames.map((g, i) => ({
    gameNumber: g.game_number,
    espnId: matched[i]?.espnId || null,
  })).filter(x => x.espnId);

  _espnSeriesCache[seriesId] = result;
  return result;
}

/**
 * Variante pour le sync auto : cherche tous les matchs ESPN de la série
 * (passés et jusqu'à aujourd'hui), sans se limiter aux finishedGames déjà enregistrés.
 * Associe les espnIds aux game_number de tous les matchs de la série dans l'ordre.
 */
async function findEspnEventsForSeriesSync(seriesId, team1, team2, seriesStartTime) {
  if (!seriesStartTime) return [];

  const abbr1 = espnAbbrev(team1);
  const abbr2 = espnAbbrev(team2);
  if (!abbr1 || !abbr2) return [];

  const allGames = (state.games[seriesId] || []).sort((a, b) => a.game_number - b.game_number);
  if (!allGames.length) return [];

  const startD = new Date(seriesStartTime);
  // On cherche jusqu'à aujourd'hui (pas besoin d'aller plus loin)
  const endD = new Date(Math.min(Date.now(), startD.getTime() + 42 * 86400000));

  // Toujours utiliser UTC pour le formatage — évite les décalages de fuseau horaire
  // qui feraient chercher un jour trop tôt (ex: 00h00 CEST = 22h00 UTC la veille)
  const fmt = d => d.getUTCFullYear().toString()
    + String(d.getUTCMonth()+1).padStart(2,'0')
    + String(d.getUTCDate()).padStart(2,'0');

  const matched = [];
  const seen = new Set();

  const chunkDays = 14;
  const cursor = new Date(startD);
  // Reculer de 2 jours pour absorber tout décalage UTC/local
  cursor.setUTCDate(cursor.getUTCDate() - 2);

  while (cursor <= endD) {
    const from = new Date(cursor);
    const to = new Date(Math.min(cursor.getTime() + chunkDays * 86400000, endD.getTime()));
    const rangeStr = `${fmt(from)}-${fmt(to)}`;

    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${rangeStr}&limit=100`);
      if (res.ok) {
        const data = await res.json();
        const allAbbrs = new Set();
        for (const ev of (data.events || [])) {
          if (seen.has(ev.id)) continue;
          const comp = ev.competitions?.[0];
          if (!comp) continue;
          const abbrs = (comp.competitors || []).map(c => (c.team?.abbreviation || '').toUpperCase());
          abbrs.forEach(a => allAbbrs.add(a));
          if (abbrs.includes(abbr1.toUpperCase()) && abbrs.includes(abbr2.toUpperCase())) {
            const evDate = ev.date ? new Date(ev.date) : null;
            if (evDate) {
              seen.add(ev.id);
              matched.push({ date: evDate, espnId: ev.id });
            }
          }
        }
        // Log de debug : affiche les abbréviations trouvées si aucun match matché
        if (!matched.length) {
          _autoSyncLog.push({ ok:false, warn:true, msg:`⚠ ${team1} vs ${team2} — ESPN plage ${rangeStr} : ${data.events?.length||0} matchs NBA, abréviations : ${[...allAbbrs].join(', ')||'aucune'} (cherche ${abbr1} et ${abbr2})` });
        }
      }
    } catch(e) {
      _autoSyncLog.push({ ok:false, warn:false, msg:`✗ ${team1} vs ${team2} — Erreur fetch ESPN plage ${rangeStr} : ${e.message}` });
    }

    cursor.setUTCDate(cursor.getUTCDate() + chunkDays + 1);
  }

  matched.sort((a, b) => a.date - b.date);

  // Associer chaque match ESPN (dans l'ordre chronologique) au game_number correspondant
  return allGames.map((g, i) => ({
    gameNumber: g.game_number,
    espnId: matched[i]?.espnId || null,
  })).filter(x => x.espnId);
}

async function findEspnEventId(gameId, team1, team2, startTime) {
  // Legacy – not used for series navigation, kept for compatibility
  if (!startTime) return null;
  const abbr1 = espnAbbrev(team1);
  const abbr2 = espnAbbrev(team2);
  const d = new Date(startTime);
  const dateStr = d.getFullYear().toString()
    + String(d.getMonth()+1).padStart(2,'0')
    + String(d.getDate()).padStart(2,'0');
  const dates = [dateStr];
  const dMinus = new Date(d); dMinus.setDate(dMinus.getDate()-1);
  const dPlus  = new Date(d); dPlus.setDate(dPlus.getDate()+1);
  dates.unshift(dMinus.getFullYear().toString()+String(dMinus.getMonth()+1).padStart(2,'0')+String(dMinus.getDate()).padStart(2,'0'));
  dates.push(dPlus.getFullYear().toString()+String(dPlus.getMonth()+1).padStart(2,'0')+String(dPlus.getDate()).padStart(2,'0'));
  for (const dt of dates) {
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${dt}&limit=50`);
      if (!res.ok) continue;
      const data = await res.json();
      const events = data.events || [];
      for (const ev of events) {
        const comp = ev.competitions?.[0];
        if (!comp) continue;
        const competitors = comp.competitors || [];
        const abbrs = competitors.map(c => (c.team?.abbreviation||'').toUpperCase());
        const matched = abbr1 && abbr2
          ? (abbrs.includes(abbr1.toUpperCase()) && abbrs.includes(abbr2.toUpperCase()))
          : abbrs.some(a => a === (abbr1||'').toUpperCase() || a === (abbr2||'').toUpperCase());
        if (matched) return ev.id;
      }
    } catch(e) { /* continue */ }
  }
  return null;
}

async function fetchEspnStats(espnEventId) {
  if (_espnStatsCache[espnEventId]) return _espnStatsCache[espnEventId];
  const res = await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${espnEventId}`);
  if (!res.ok) throw new Error('ESPN indisponible');
  const data = await res.json();
  const parsed = parseEspnStats(data);
  _espnStatsCache[espnEventId] = parsed;
  return parsed;
}

function parseEspnStats(data) {
  const comp = data.header?.competitions?.[0] || data.boxscore?.teams?.[0] && data;
  const boxscore = data.boxscore || {};
  const teams = boxscore.teams || [];

  // Score + quart-temps
  const headerComp = data.header?.competitions?.[0];
  const homeTeam = headerComp?.competitors?.find(c => c.homeAway === 'home');
  const awayTeam = headerComp?.competitors?.find(c => c.homeAway === 'away');

  const homeName = homeTeam?.team?.shortDisplayName || homeTeam?.team?.displayName || '?';
  const awayName = awayTeam?.team?.shortDisplayName || awayTeam?.team?.displayName || '?';
  const homeScore = homeTeam?.score || '—';
  const awayScore = awayTeam?.score || '—';

  // Linescores (quarts)
  const homeLinescores = homeTeam?.linescores?.map(l => l.displayValue) || [];
  const awayLinescores = awayTeam?.linescores?.map(l => l.displayValue) || [];

  // Leaders
  const leaders = [];
  (data.leaders || []).forEach(cat => {
    const leader = cat.leaders?.[0];
    if (!leader) return;
    leaders.push({
      category: cat.shortDisplayName || cat.displayName || '',
      value: leader.displayValue || '',
      name: leader.athlete?.shortName || leader.athlete?.displayName || '?',
      team: leader.team?.abbreviation || '',
    });
  });

  // Boxscore joueurs
  const teamBoxes = teams.map(t => {
    const teamName = t.team?.shortDisplayName || t.team?.displayName || '?';
    const stats = t.statistics || [];
    const athletes = boxscore.players?.find(p => p.team?.id === t.team?.id)?.statistics?.[0];
    const playerRows = (athletes?.athletes || []).map(a => {
      const vals = a.stats || [];
      const labels = athletes.labels || [];
      const stat = (key) => {
        const i = labels.indexOf(key);
        return i >= 0 ? (vals[i] || '0') : '—';
      };
      return {
        name: a.athlete?.shortName || a.athlete?.displayName || '?',
        min: stat('MIN'),
        pts: stat('PTS'),
        reb: stat('REB'),
        ast: stat('AST'),
        stl: stat('STL'),
        blk: stat('BLK'),
        fg: stat('FG'),
        tp: stat('3PT'),
        ft: stat('FT'),
        to: stat('TO'),
      };
    }).filter(p => p.min !== '0:00' && p.min !== '0' && p.min !== '—');
    return { teamName, players: playerRows };
  });

  return { homeName, awayName, homeScore, awayScore, homeLinescores, awayLinescores, leaders, teamBoxes };
}

async function openSeriesStats(seriesId, team1, team2) {
  const existing = document.getElementById('stats-overlay');
  if (existing) existing.remove();

  const s = state.series.find(x => x.id === seriesId);
  const finishedGames = (state.games[seriesId] || []).filter(g => g.status === 'finished').sort((a,b) => a.game_number - b.game_number);
  if (!finishedGames.length) return toast('Aucun match joué dans cette série');

  // Crée la modale avec loader
  const overlay = document.createElement('div');
  overlay.className = 'stats-overlay';
  overlay.id = 'stats-overlay';
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  overlay.innerHTML = `
    <div class="stats-sheet" onclick="event.stopPropagation()">
      <div class="stats-handle"></div>
      <div class="stats-header">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div>
            <div style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:900;text-transform:uppercase">
              ${team1} vs ${team2}
            </div>
            <div style="font-size:11px;color:var(--muted);margin-top:2px">Stats ESPN</div>
          </div>
          <button class="btn btn-sm btn-ghost" onclick="document.getElementById('stats-overlay').remove()">✕</button>
        </div>
      </div>
      <div class="stats-body">
        <div class="stats-loading">
          <div class="spinner" style="margin:0 auto 14px"></div>
          Recherche des matchs ESPN…
        </div>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  try {
    const gameList = await findEspnEventsForSeries(seriesId, team1, team2, s?.start_time);

    if (!gameList.length) {
      document.querySelector('#stats-overlay .stats-body').innerHTML =
        `<div class="stats-error">😕 Matchs introuvables sur ESPN.<br><span style="font-size:11px">Vérifiez que la date de début de série est renseignée.</span></div>`;
      return;
    }

    // On garde l'index du match courant dans la modale
    overlay._currentIndex = 0;
    overlay._gameList = gameList;
    overlay._team1 = team1;
    overlay._team2 = team2;

    await loadSeriesStatsPage(0);
  } catch(e) {
    const body = document.querySelector('#stats-overlay .stats-body');
    if (body) body.innerHTML = `<div class="stats-error">❌ Impossible de charger les stats.<br><span style="font-size:11px">${e.message}</span></div>`;
  }
}

async function loadSeriesStatsPage(index) {
  const overlay = document.getElementById('stats-overlay');
  if (!overlay) return;
  const gameList = overlay._gameList;
  const team1 = overlay._team1;
  const team2 = overlay._team2;
  const entry = gameList[index];
  if (!entry) return;

  overlay._currentIndex = index;
  const total = gameList.length;
  const gameNumber = entry.gameNumber;

  // Affiche loader dans le body
  const sheet = overlay.querySelector('.stats-sheet');
  const bodyEl = sheet.querySelector('.stats-body');
  bodyEl.innerHTML = `<div class="stats-loading"><div class="spinner" style="margin:0 auto 14px"></div>Chargement du match ${gameNumber}…</div>`;

  try {
    const stats = await fetchEspnStats(entry.espnId);
    renderSeriesStatsInModal(stats, team1, team2, gameNumber, entry.espnId, index, total);
  } catch(e) {
    bodyEl.innerHTML = `<div class="stats-error">❌ Impossible de charger les stats.<br><span style="font-size:11px">${e.message}</span></div>`;
  }
}

function renderSeriesStatsInModal(stats, team1, team2, gameNumber, espnId, currentIndex, total) {
  const overlay = document.getElementById('stats-overlay');
  if (!overlay) return;
  const sheet = overlay.querySelector('.stats-sheet');

  const qLabels = ['Q1','Q2','Q3','Q4','OT'];
  const homeQ = stats.homeLinescores.map((v,i) => `<span class="stats-q">${qLabels[i]||'OT'} <strong style="color:var(--text)">${v}</strong></span>`).join('');
  const awayQ = stats.awayLinescores.map((v,i) => `<span class="stats-q">${qLabels[i]||'OT'} <strong style="color:var(--text)">${v}</strong></span>`).join('');

  const homeWon = Number(stats.homeScore) > Number(stats.awayScore);
  const awayWon = Number(stats.awayScore) > Number(stats.homeScore);

  const topLeaders = stats.leaders.filter(l => {
    const cat = (l.category || '').toUpperCase();
    return ['PTS','REB','AST'].includes(cat) || ['Points','Rebonds','Passes'].some(x => (l.category||'').includes(x));
  }).slice(0,3);
  const leadersHTML = topLeaders.length ? `
    <div class="stats-section-title">Leaders</div>
    <div class="stats-leaders">
      ${topLeaders.map(l => `
        <div class="stats-leader-card">
          <div class="stats-leader-cat">${l.category}</div>
          <div class="stats-leader-val">${l.value.split(' ')[0]}</div>
          <div class="stats-leader-name">${l.name}</div>
          <div class="stats-leader-team">${l.team}</div>
        </div>`).join('')}
    </div>` : '';

  const boxHTML = stats.teamBoxes.map(tb => {
    if (!tb.players.length) return '';
    const maxPts = Math.max(...tb.players.map(p => Number(p.pts)||0));
    return `
      <div class="stats-box-team">${tb.teamName}</div>
      <table class="stats-box-table">
        <thead><tr>
          <th style="text-align:left">Joueur</th>
          <th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th>
        </tr></thead>
        <tbody>
          ${tb.players.map(p => `
            <tr class="${(Number(p.pts)||0) === maxPts && maxPts > 0 ? 'top-scorer' : ''}">
              <td>${p.name}</td>
              <td>${p.min}</td>
              <td style="color:${(Number(p.pts)||0)===maxPts&&maxPts>0?'var(--gold)':'inherit'};font-weight:${(Number(p.pts)||0)===maxPts&&maxPts>0?'800':'400'}">${p.pts}</td>
              <td>${p.reb}</td><td>${p.ast}</td><td>${p.stl}</td><td>${p.blk}</td><td>${p.to}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  }).join('');

  // Navigation dots
  const dotsHTML = total > 1 ? `
    <div style="display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:12px">
      ${Array.from({length:total},(_,i) => `
        <button onclick="loadSeriesStatsPage(${i})"
          style="width:${i===currentIndex?'24':'8'}px;height:8px;border-radius:999px;border:none;cursor:pointer;
                 transition:all .25s;background:${i===currentIndex?'var(--accent)':'rgba(255,255,255,0.2)'}">
        </button>`).join('')}
    </div>` : '';

  // Nav prev/next
  const navHTML = total > 1 ? `
    <div style="display:flex;gap:8px;margin-bottom:14px">
      <button class="btn btn-sm${currentIndex===0?' btn-ghost':''}" style="flex:1"
        onclick="loadSeriesStatsPage(${currentIndex-1})"
        ${currentIndex===0?'disabled':''}>← Match ${currentIndex > 0 ? overlay._gameList[currentIndex-1].gameNumber : ''}</button>
      <button class="btn btn-sm${currentIndex===total-1?' btn-ghost':''}" style="flex:1"
        onclick="loadSeriesStatsPage(${currentIndex+1})"
        ${currentIndex===total-1?'disabled':''}>Match ${currentIndex < total-1 ? overlay._gameList[currentIndex+1].gameNumber : ''} →</button>
    </div>` : '';

  sheet.innerHTML = `
    <div class="stats-handle"></div>
    <div class="stats-header">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div style="font-family:'Barlow Condensed',sans-serif;font-size:20px;font-weight:900;text-transform:uppercase">
            ${team1} vs ${team2}
          </div>
          <div style="font-size:11px;color:var(--muted);margin-top:2px">Match ${gameNumber} · Stats ESPN</div>
        </div>
        <button class="btn btn-sm btn-ghost" onclick="document.getElementById('stats-overlay').remove()">✕</button>
      </div>
    </div>
    <div class="stats-body" id="stats-body-swipe">
      ${navHTML}
      <div class="stats-score-block">
        <div class="stats-team-score">
          <div class="stats-team-name">${stats.awayName}</div>
          <div class="stats-team-pts" style="color:${awayWon?'var(--green)':'var(--text)'}">${stats.awayScore}</div>
          <div class="stats-quarters">${awayQ}</div>
        </div>
        <div class="stats-sep">–</div>
        <div class="stats-team-score">
          <div class="stats-team-name">${stats.homeName}</div>
          <div class="stats-team-pts" style="color:${homeWon?'var(--green)':'var(--text)'}">${stats.homeScore}</div>
          <div class="stats-quarters">${homeQ}</div>
        </div>
      </div>
      ${leadersHTML}
      ${boxHTML ? `<div class="stats-section-title">Boxscore</div>${boxHTML}` : ''}
      <div style="text-align:center;margin-top:12px">
        <a href="https://www.espn.com/nba/game/_/gameId/${espnId}" target="_blank"
           style="font-size:11px;color:var(--muted);text-decoration:none">
          Voir sur ESPN →
        </a>
      </div>
      ${dotsHTML}
    </div>`;

  // Swipe tactile gauche/droite
  const bodyEl = sheet.querySelector('#stats-body-swipe');
  if (bodyEl && total > 1) {
    let touchStartX = null;
    bodyEl.addEventListener('touchstart', e => { touchStartX = e.touches[0].clientX; }, { passive: true });
    bodyEl.addEventListener('touchend', e => {
      if (touchStartX === null) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      touchStartX = null;
      if (Math.abs(dx) < 40) return; // trop petit, on ignore
      const overlay = document.getElementById('stats-overlay');
      if (!overlay) return;
      const idx = overlay._currentIndex;
      if (dx < 0 && idx < total - 1) loadSeriesStatsPage(idx + 1); // swipe gauche → suivant
      if (dx > 0 && idx > 0)         loadSeriesStatsPage(idx - 1); // swipe droite → précédent
    }, { passive: true });
  }
}

async function openGameStats(gameId, team1, team2, gameNumber) {
  // Legacy: cherche la série parente et délègue à openSeriesStats
  const seriesId = Object.keys(state.games).find(sid =>
    (state.games[sid]||[]).some(g => g.id === gameId)
  );
  if (seriesId) {
    await openSeriesStats(seriesId, team1, team2);
    // Après chargement, on navigue vers le bon match
    const overlay = document.getElementById('stats-overlay');
    if (overlay?._gameList) {
      const idx = overlay._gameList.findIndex(x => x.gameNumber === gameNumber);
      if (idx >= 0 && idx !== overlay._currentIndex) await loadSeriesStatsPage(idx);
    }
    return;
  }
  toast('Série introuvable');
}

// ══════════════════════════════════════════════════
// LEADERBOARD SNAPSHOT (dynamique post-sync)
// ══════════════════════════════════════════════════

const LB_SNAPSHOT_KEY = 'nba26_lb_snapshot';

/**
 * Sauvegarde le classement actuel en localStorage (appelé après chaque sync).
 * Format : { [playerId]: rank }
 */
function _saveLeaderboardSnapshot() {
  try {
    const ranks = {};
    state.leaderboard.forEach((p, i) => { ranks[p.id] = i + 1; });
    localStorage.setItem(LB_SNAPSHOT_KEY, JSON.stringify({ ranks, ts: Date.now() }));
  } catch(e) {}
}

/**
 * Lit le snapshot sauvegardé.
 * Retourne { ranks: {playerId: rank}, ts } ou null.
 */
function _loadLeaderboardSnapshot() {
  try {
    const raw = localStorage.getItem(LB_SNAPSHOT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch(e) { return null; }
}

/**
 * Retourne l'indicateur de tendance pour un joueur donné.
 * ↑ vert si monté, ↓ rouge si descendu, = gris si stable.
 */
function _trendArrow(playerId, currentRank) {
  const snap = _loadLeaderboardSnapshot();
  if (!snap || !snap.ranks) return '';
  const prevRank = snap.ranks[playerId];
  if (prevRank === undefined) return '';
  const diff = prevRank - currentRank; // positif = monté
  if (diff > 0) return `<span style="font-size:13px;color:var(--green);font-weight:800;margin-left:4px" title="Monté de ${diff} place(s) depuis le dernier sync">↑</span>`;
  if (diff < 0) return `<span style="font-size:13px;color:var(--red);font-weight:800;margin-left:4px" title="Descendu de ${Math.abs(diff)} place(s) depuis le dernier sync">↓</span>`;
  return `<span style="font-size:13px;color:var(--muted);font-weight:700;margin-left:4px" title="Stable depuis le dernier sync">=</span>`;
}

