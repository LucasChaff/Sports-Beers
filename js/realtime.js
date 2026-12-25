// ══════════════════════════════════════════════════
// REALTIME
// ══════════════════════════════════════════════════
function subscribeRealtime() {
  sb.channel('db-all')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'series' }, async () => {
      if (state.loading) return;
      if (skipNextSeriesRealtime > 0) { skipNextSeriesRealtime--; return; }
      // ⚠️ Capturer le snapshot AVANT le reload — sinon la comparaison rate toujours
      const snapshotBefore = new Set(state.series.filter(s => s.status === 'finished').map(s => s.id));
      await loadSeries();
      await loadPredictions();
      computeLeaderboard();
      // Passer le snapshot "avant" pour détecter les nouvelles séries finished
      checkAndShowResultBanner(snapshotBefore);
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, async () => {
      if (state.loading) return;
      if (skipNextGamesRealtime > 0) { skipNextGamesRealtime--; return; }
      await loadSeries();
      await loadPredictions();
      computeLeaderboard();
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'predictions' }, async () => {
      if (state.loading) return;
      if (skipNextPredictionRealtime > 0) { skipNextPredictionRealtime--; return; }
      await loadPredictions();
      computeLeaderboard();
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, async () => {
      if (state.loading) return;
      if (skipNextPlayersRealtime > 0) { skipNextPlayersRealtime--; return; }
      await loadPlayers();
      await loadPredictions();
      computeLeaderboard();
      // Re-valider que le joueur connecté existe toujours
      if (state.currentPlayer) {
        const still = state.players.find(p => p.id === state.currentPlayer.id);
        if (!still) {
          state.currentPlayer = null;
          localStorage.removeItem('nba26_player');
          state.showOnboarding = true;
          state.onboardLogin = state.players.length > 0;
        } else {
          state.currentPlayer = still;
        }
      }
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, async () => {
      if (state.loading) return;
      if (skipNextSettingsRealtime > 0) { skipNextSettingsRealtime--; return; }
      await loadSettings();
      computeLeaderboard();
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'mvp_predictions' }, async () => {
      if (state.loading) return;
      await loadMvpPredictions();
      computeLeaderboard();
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'champion_predictions' }, async () => {
      if (state.loading) return;
      await loadChampionPredictions();
      computeLeaderboard();
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'double_down' }, async () => {
      if (state.loading) return;
      await loadDoubleDowns();
      computeLeaderboard();
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'leagues' }, async () => {
      if (state.loading) return;
      await loadLeagues();
      render();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'league_members' }, async () => {
      if (state.loading) return;
      await loadLeagues();
      render();
    })
    .subscribe();
}

// ══════════════════════════════════════════════════
// 1. BANNIÈRE DE RÉSULTAT — avec file d'attente et rattrapage des bannières manquées
// ══════════════════════════════════════════════════

// Clé localStorage par joueur — chaque compte a son propre historique de bannières vues
function _seenKey() {
  const pid = state.currentPlayer?.id || 'anonymous';
  return 'nba26_seen_finished_' + pid;
}
function _getSeenIds() {
  try { return new Set(JSON.parse(localStorage.getItem(_seenKey()) || '[]')); }
  catch { return new Set(); }
}
function _markSeen(id) {
  const seen = _getSeenIds();
  seen.add(id);
  localStorage.setItem(_seenKey(), JSON.stringify([...seen]));
}

// Cache pour le realtime : snapshot des finished juste avant chaque reload
let _lastFinishedSeriesIds = new Set();

// File d'attente des bannières à afficher
let _bannerQueue = [];
let _bannerRunning = false;
let _currentBannerSeriesId = null;

function _enqueueBanners(seriesList, missed = false) {
  _bannerQueue.push(...seriesList.map(s => ({ series: s, missed })));
  if (!_bannerRunning) _drainBannerQueue();
}

function _drainBannerQueue() {
  if (_bannerQueue.length === 0) { _bannerRunning = false; return; }
  _bannerRunning = true;
  const { series, missed } = _bannerQueue.shift();
  showResultBanner(series, missed);
  // Attendre 8.5s (durée auto-dismiss + marge) avant la suivante
  setTimeout(_drainBannerQueue, 4500);
}

// Appelée au boot — initialise le cache ET rejoue les bannières manquées
function initFinishedSeriesCache() {
  const seen = _getSeenIds();
  const nowFinished = state.series.filter(s => s.status === 'finished');

  // Séries finies pas encore vues = bannières manquées
  const missed = nowFinished.filter(s => !seen.has(s.id));

  // Initialise le cache realtime avec l'état actuel
  _lastFinishedSeriesIds = new Set(nowFinished.map(s => s.id));

  if (missed.length > 0) {
    // Petit délai pour laisser l'UI se rendre d'abord
    setTimeout(() => _enqueueBanners(missed, true), 800);
  }
}

// Appelée à chaque event realtime sur la table series
function checkAndShowResultBanner(snapshotBefore) {
  // Utilise le snapshot passé en paramètre (capturé avant loadSeries)
  // ou le cache interne si appelé sans argument
  const ref = snapshotBefore || _lastFinishedSeriesIds;
  const nowFinished = state.series.filter(s => s.status === 'finished');
  const newlyFinished = nowFinished.filter(s => !ref.has(s.id));
  // Met à jour le cache interne
  _lastFinishedSeriesIds = new Set(nowFinished.map(s => s.id));
  if (newlyFinished.length > 0) _enqueueBanners(newlyFinished, false);
}

function showResultBanner(series, missed = false) {
  // Calcule les points gagnés par chaque joueur sur cette série
  const ap = state.predictions.filter(p => p.series_id === series.id);
  const roundPts = getRoundPoints(series.round);

  const rows = ap.map(pred => {
    const pl = getPlayer(pred.player_id);
    if (!pl) return null;
    const winOk = pred.predicted_series_winner === series.series_winner;
    const exactOk = winOk && Number(pred.predicted_series_games) === Number(series.series_games);
    const sGames = state.games[series.id] || [];
    const gPreds = pred.game_predictions || [];
    let ptsSW = winOk ? roundPts.series : 0;
    let ptsSE = exactOk ? roundPts.exact : 0;
    let ptsG = 0;
    sGames.forEach(g => {
      if (g.status !== 'finished' || !g.winner) return;
      const gp = gPreds.find(x => Number(x.game_number) === Number(g.game_number));
      if (gp && gp.predicted_winner === g.winner) ptsG += roundPts.match;
    });
    const dd = state.doubleDowns.find(d => d.player_id === pred.player_id && d.series_id === series.id);
    if (dd) { ptsG *= 2; if (winOk) { ptsSW *= 2; ptsSE *= 2; } }
    const total = ptsSW + ptsSE + ptsG;
    return { pl, total, winOk, ddActive: !!dd && winOk };
  }).filter(Boolean).sort((a, b) => b.total - a.total);

  // Confettis si au moins quelqu'un a des points
  if (rows.some(r => r.total > 0)) spawnConfetti();

  const existing = document.getElementById('result-banner');
  if (existing) existing.remove();

  const rowsHTML = rows.map(r => `
    <div class="result-banner-row">
      ${avatarImg(r.pl, '22px')}
      <span style="font-weight:600">${r.pl.name}</span>
      ${r.winOk ? `<span class="badge badge-green" style="font-size:9px">✓</span>` : `<span class="badge badge-gray" style="font-size:9px">✗</span>`}
      ${r.ddActive ? `<span class="dd-badge" style="font-size:9px;padding:1px 5px">🎲</span>` : ''}
      <span class="result-banner-pts" style="color:${r.total > 0 ? (r.ddActive ? 'var(--gold)' : 'var(--green)') : 'var(--muted)'}">
        ${r.total > 0 ? '+' + r.total : '—'}
      </span>
    </div>
  `).join('');

  const logo = teamLogo(series.series_winner);
  const logoHTML = logo ? `<img src="${logo}" style="width:24px;height:24px;object-fit:contain;filter:drop-shadow(0 1px 4px rgba(0,0,0,.5))" onerror="this.style.display='none'">` : '🏆';
  const missedLabel = missed ? `<span style="font-size:10px;font-weight:600;color:var(--muted);background:rgba(255,255,255,0.07);border-radius:999px;padding:2px 8px;letter-spacing:0.06em;text-transform:uppercase;margin-left:4px">manqué</span>` : '';

  const html = `
    <div class="result-banner" id="result-banner">
      <div class="result-banner-inner" id="result-banner-inner">
        <button class="result-banner-close" onclick="dismissResultBanner()">✕</button>
        <div class="result-banner-title">
          ${logoHTML}
          ${series.series_winner} en ${series.series_games}
          ${missedLabel}
        </div>
        <div class="result-banner-scores">${rowsHTML}</div>
        <div class="result-banner-progress" id="result-banner-progress"></div>
      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', html);

  // Mémoriser l'id de la série affichée (sera marquée "vue" au dismiss)
  _currentBannerSeriesId = series.id;

  // Indicateur si d'autres bannières sont en file d'attente
  if (_bannerQueue.length > 0) {
    const inner = document.getElementById('result-banner-inner');
    if (inner) {
      const pill = document.createElement('div');
      pill.style.cssText = 'margin-top:8px;font-size:10px;color:var(--muted);text-align:center;letter-spacing:0.06em;text-transform:uppercase;';
      pill.textContent = `+${_bannerQueue.length} autre${_bannerQueue.length > 1 ? 's' : ''} résultat${_bannerQueue.length > 1 ? 's' : ''} manqué${_bannerQueue.length > 1 ? 's' : ''}`;
      inner.appendChild(pill);
    }
  }

  // Auto-dismiss après 8 secondes
  setTimeout(() => dismissResultBanner(), 4000);
}

function dismissResultBanner() {
  const inner = document.getElementById('result-banner-inner');
  if (!inner) return;
  // Marquer la série comme vue au moment où la bannière disparaît
  if (_currentBannerSeriesId) {
    _markSeen(_currentBannerSeriesId);
    _currentBannerSeriesId = null;
  }
  inner.classList.add('hiding');
  setTimeout(() => document.getElementById('result-banner')?.remove(), 320);
}

function spawnConfetti() {
  const colors = ['#f5c518','#e8422a','#3d7fff','#1db954','#a855f7','#f59e0b'];
  for (let i = 0; i < 28; i++) {
    setTimeout(() => {
      const el = document.createElement('div');
      el.className = 'confetti-piece';
      el.style.cssText = `
        left:${10 + Math.random() * 80}vw;
        top:${Math.random() * 30}px;
        background:${colors[Math.floor(Math.random() * colors.length)]};
        width:${6 + Math.random() * 6}px;
        height:${6 + Math.random() * 6}px;
        border-radius:${Math.random() > .5 ? '50%' : '2px'};
        animation-duration:${0.9 + Math.random() * 0.8}s;
        animation-delay:${Math.random() * 0.4}s;
      `;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 2000);
    }, i * 30);
  }
}

// ══════════════════════════════════════════════════
// 2. RÉCAPITULATIF DE FIN DE ROUND
// ══════════════════════════════════════════════════
function getRoundRecap(round) {
  // Tous les joueurs, points gagnés uniquement sur ce round
  const seriesOfRound = state.series.filter(s => s.round === round && s.status === 'finished');
  if (!seriesOfRound.length) return null;

  const playerPoints = {};
  state.players.forEach(p => { playerPoints[p.id] = 0; });

  seriesOfRound.forEach(s => {
    const roundPts = getRoundPoints(s.round);
    const ap = state.predictions.filter(p => p.series_id === s.id);
    ap.forEach(pred => {
      if (!playerPoints.hasOwnProperty(pred.player_id)) return;
      const winOk = pred.predicted_series_winner === s.series_winner;
      const exactOk = winOk && Number(pred.predicted_series_games) === Number(s.series_games);
      const sGames = state.games[s.id] || [];
      const gPreds = pred.game_predictions || [];
      let sw = winOk ? roundPts.series : 0;
      let se = exactOk ? roundPts.exact : 0;
      let sg = 0;
      sGames.forEach(g => {
        if (g.status !== 'finished' || !g.winner) return;
        const gp = gPreds.find(x => Number(x.game_number) === Number(g.game_number));
        if (gp && gp.predicted_winner === g.winner) sg += roundPts.match;
      });
      const dd = state.doubleDowns.find(d => d.player_id === pred.player_id && d.series_id === s.id);
      if (dd) { sg *= 2; if (winOk) { sw *= 2; se *= 2; } }
      playerPoints[pred.player_id] += sw + se + sg;
    });
  });

  return state.players
    .map(p => ({ player: p, pts: playerPoints[p.id] || 0 }))
    .sort((a, b) => b.pts - a.pts);
}

function renderRoundRecapCard(round) {
  // N'afficher que si le round est entièrement terminé
  const seriesOfRound = state.series.filter(s => s.round === round);
  if (!seriesOfRound.length) return '';
  const allDone = seriesOfRound.every(s => s.status === 'finished');
  if (!allDone) return '';

  const recap = getRoundRecap(round);
  if (!recap) return '';

  const ROUND_EMOJI = {
    'Premier tour': '🥊', 'Demi-finales': '⚡',
    'Finales de conférence': '🔥', 'Finales NBA': '👑'
  };

  const rows = recap.map((r, i) => {
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i+1}.`;
    return `
      <div class="round-recap-row">
        <span class="round-recap-rank">${medal}</span>
        ${avatarImg(r.player, '24px')}
        <span style="font-weight:600;font-size:13px">${r.player.name}</span>
        <span class="round-recap-pts" style="color:${r.pts > 0 ? 'var(--blue)' : 'var(--muted)'}">
          ${r.pts > 0 ? '+' + r.pts : '—'}
        </span>
      </div>`;
  }).join('');

  return `
    <div class="round-recap">
      <div class="round-recap-title">${ROUND_EMOJI[round] || '🏅'} Récap du round</div>
      <div class="round-recap-name">${round}</div>
      <div class="round-recap-rows">${rows}</div>
    </div>`;
}

// ══════════════════════════════════════════════════
// 3. COMPTE À REBOURS
// ══════════════════════════════════════════════════
function formatCountdown(targetIso) {
  const diff = new Date(targetIso) - new Date();
  if (diff <= 0) return null;
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const urgent = diff < 3600000; // moins d'1h

  let label = '';
  if (days > 0) label = `${days}j ${hours}h ${mins}m`;
  else if (hours > 0) label = `${hours}h ${mins}m`;
  else if (mins > 0) label = `${mins}m ${String(secs).padStart(2,'0')}s`;
  else label = `${secs}s`;

  return { label, urgent };
}

// Met à jour tous les comptes à rebours en live sans re-render
function tickCountdowns() {
  document.querySelectorAll('[data-countdown]').forEach(el => {
    const iso = el.dataset.countdown;
    const result = formatCountdown(iso);
    if (!result) {
      el.textContent = '🔒 Verrouillé';
      el.className = 'countdown-badge urgent';
    } else {
      el.textContent = '⏳ ' + result.label;
      el.className = 'countdown-badge' + (result.urgent ? ' urgent' : '');
    }
  });
}

// Lance le ticker toutes les secondes
function startCountdownTicker() {
  setInterval(tickCountdowns, 1000);
}

function countdownBadgeHTML(startTimeIso) {
  if (!startTimeIso) return '';
  const result = formatCountdown(startTimeIso);
  if (!result) return `<span class="countdown-badge urgent">🔒 Verrouillé</span>`;
  return `<span class="countdown-badge${result.urgent ? ' urgent' : ''}" data-countdown="${startTimeIso}">⏳ ${result.label}</span>`;
}

