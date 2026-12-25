// ══════════════════════════════════════════════════
// CONFIG — remplace par tes clés Supabase
// ══════════════════════════════════════════════════
const SUPABASE_URL = 'https://xuqjqnjsjwzryqdnuqgl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_38VfDqnFBj7E8EpAtW38nA_m7zAntx8';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const APP_VERSION = '2026-04-13-01';
const SW_URL = `./sw.js?v=${APP_VERSION}`;

// ── PUSH NOTIFICATIONS ──
const VAPID_PUBLIC_KEY = 'BALx86LdkdnnPWBBZDTusT79ALqChv0VL8OdWJi0MYAh7s0spBG4VIEZvXctk71uELFoh9Uj1wi_PlzVDtBrO90';

// ══════════════════════════════════════════════════
// STATE
// ══════════════════════════════════════════════════
let state = {
  loading:true, currentPage:'leaderboard',
  currentPlayer:null, showOnboarding:false,
  onboardLogin:false, selectedLoginPlayer:null,
  adminAuthed:false, adminPage:'series',
  series:[], games:{}, predictions:[], teamSeeds:{},
  players:[], settings:{}, leaderboard: [],
  mvpPredictions: [],
  championPredictions: [],
  doubleDowns: [],
  pushStatus: 'off', // 'on' | 'off' | 'denied' | 'unsupported' — mis à jour de façon async, jamais en plein render
  // Scores live ESPN : { seriesId: { team1Score, team2Score, gameNumber, period, clock, status } }
  liveScores: {},
  // Leagues
  leagues: [],          // toutes les leagues
  leagueMembers: [],    // tous les membres de toutes les leagues
  activeLeagueId: null, // null = vue globale
};

// ── LIVE SCORES ──────────────────────────────────────────────────────
let _livePollingTimer = null;
let _livePollingActive = false;

/**
 * Interroge le scoreboard ESPN d'aujourd'hui pour récupérer les matchs
 * en cours entre les équipes de nos séries actives.
 * Retourne un objet { seriesId: { team1Score, team2Score, gameNumber, period, clock, status } }
 */
async function fetchLiveScores() {
  const activeSeries = state.series.filter(s => s.status !== 'finished' && isLocked(s));
  if (!activeSeries.length) return {};

  const today = new Date();
  const fmt = d => d.getFullYear().toString()
    + String(d.getMonth()+1).padStart(2,'0')
    + String(d.getDate()).padStart(2,'0');
  // On cherche aussi hier (matchs nocturnes US = matin EU)
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  const dates = [fmt(yesterday), fmt(today)];

  const liveData = {};

  for (const dateStr of dates) {
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${dateStr}&limit=50`);
      if (!res.ok) continue;
      const data = await res.json();

      for (const ev of (data.events || [])) {
        const comp = ev.competitions?.[0];
        if (!comp) continue;

        const statusName = ev.status?.type?.name || '';
        const completed  = ev.status?.type?.completed === true;
        // On s'intéresse aux matchs en cours, y compris les pauses entre quarts/mi-temps
        const LIVE_STATUSES = new Set([
          'STATUS_IN_PROGRESS',
          'STATUS_HALFTIME',
          'STATUS_END_PERIOD',
          'STATUS_END_QUARTER',
          'STATUS_END_HALF',
          'STATUS_OVERTIME',
          'STATUS_FIRST_HALF',
          'STATUS_SECOND_HALF',
        ]);
        const isInProgress = LIVE_STATUSES.has(statusName)
          || (ev.status?.type?.state === 'in' && !completed);
        if (!isInProgress) continue;

        const competitors = comp.competitors || [];
        const homeC = competitors.find(c => c.homeAway === 'home');
        const awayC = competitors.find(c => c.homeAway === 'away');
        if (!homeC || !awayC) continue;

        const homeAbbr = (homeC.team?.abbreviation || '').toUpperCase();
        const awayAbbr = (awayC.team?.abbreviation || '').toUpperCase();

        // Chercher à quelle série de notre app ce match appartient
        for (const s of activeSeries) {
          const a1 = (espnAbbrev(s.team1) || '').toUpperCase();
          const a2 = (espnAbbrev(s.team2) || '').toUpperCase();
          if (!a1 || !a2) continue;

          const matches = (homeAbbr === a1 && awayAbbr === a2) || (homeAbbr === a2 && awayAbbr === a1);
          if (!matches) continue;

          // Déterminer qui est team1 et qui est team2
          const team1IsHome = homeAbbr === a1;
          const team1Score = Number(team1IsHome ? homeC.score : awayC.score) || 0;
          const team2Score = Number(team1IsHome ? awayC.score : homeC.score) || 0;

          // Numéro du match : finishedGames + 1
          const finishedCount = (state.games[s.id] || []).filter(g => g.status === 'finished').length;
          const gameNumber = finishedCount + 1;

          // Période / clock
          const period = ev.status?.period || 0;
          const clock  = ev.status?.displayClock || '';
          const periodLabel = period > 4 ? `OT${period - 4}` : `Q${period}`;

          liveData[s.id] = { team1Score, team2Score, gameNumber, period, clock, periodLabel, espnId: ev.id };
          break;
        }
      }
    } catch(e) { /* réseau indispo, on ignore */ }
  }

  return liveData;
}

async function refreshLiveScores() {
  const live = await fetchLiveScores();
  const hadLive = Object.keys(state.liveScores).length > 0;
  const hasLive = Object.keys(live).length > 0;
  state.liveScores = live;

  // Re-render uniquement les zones concernées sans full render
  _patchLiveUI();

  // Démarrer ou arrêter le polling selon qu'il y a des matchs live
  if (hasLive && !_livePollingActive) {
    _startLivePolling();
  } else if (!hasLive && _livePollingActive) {
    _stopLivePolling();
    // Si on vient de perdre le live → render complet pour nettoyer
    if (hadLive) render();
  }
}

function _startLivePolling() {
  if (_livePollingActive) return;
  _livePollingActive = true;
  _livePollingTimer = setInterval(refreshLiveScores, 30000); // toutes les 30s
  console.log('[Live] Polling démarré');
}

function _stopLivePolling() {
  _livePollingActive = false;
  if (_livePollingTimer) { clearInterval(_livePollingTimer); _livePollingTimer = null; }
  console.log('[Live] Polling arrêté');
}

/**
 * Patch direct du DOM pour les zones live sans re-render complet.
 * Met à jour : score live dans séries, flèches+delta dans leaderboard, footer bracket.
 */
function _patchLiveUI() {
  // Patch scores live dans les cards de séries
  for (const [sid, live] of Object.entries(state.liveScores)) {
    const el = document.getElementById(`live-score-${sid}`);
    if (el) el.innerHTML = _liveScoreHTML(sid, live);
  }

  // Patch leaderboard delta (si on est sur la page leaderboard)
  const lbProjEl = document.getElementById('lb-live-projection');
  if (lbProjEl) lbProjEl.outerHTML = _renderLeaderboardWithLive();
  else {
    // Si le DOM n'a pas encore le slot, on fait un render complet (première fois)
    if (state.currentPage === 'leaderboard' && Object.keys(state.liveScores).length > 0) render();
  }

  // Patch footers du bracket (si on est sur la page bracket)
  if (state.currentPage === 'bracket') {
    for (const [sid, live] of Object.entries(state.liveScores)) {
      const el = document.getElementById(`bk-footer-${sid}`);
      if (!el) continue;
      const ls1 = live.team1Score;
      const ls2 = live.team2Score;
      const lsLabel = live.periodLabel || '';
      const lsClock = live.clock || '';
      el.innerHTML = `<div class="bk-match-footer live-dot" style="padding:5px 8px;line-height:1.4">
        <span style="font-family:'DM Mono',monospace;font-size:10px;font-weight:600;letter-spacing:0.02em;color:var(--amber)">${ls1} – ${ls2}</span>
        <span style="color:var(--muted);font-size:9px;margin-left:4px">${lsLabel}${lsClock ? ' ' + lsClock : ''}</span>
      </div>`;
    }
  }
}

/**
 * Calcule pour chaque joueur le delta de points projeté si le score live
 * était le résultat final du match en cours.
 * Retourne { playerId: { pts: number, hasPred: bool } }
 */
function computeLiveDelta() {
  const delta = {};
  state.players.forEach(p => { delta[p.id] = { pts: 0, hasPred: false }; });

  for (const [sid, live] of Object.entries(state.liveScores)) {
    const s = state.series.find(x => x.id === sid);
    if (!s) continue;

    // Vainqueur projeté selon le score live actuel
    const projectedWinner = live.team1Score > live.team2Score ? s.team1
      : live.team2Score > live.team1Score ? s.team2 : null;
    if (!projectedWinner) continue;

    const roundPoints = getRoundPoints(s.round);
    const ptsMW = roundPoints.match;

    state.predictions.forEach(pred => {
      if (pred.series_id !== sid) return;
      if (delta[pred.player_id] === undefined) return;

      const gamePreds = Array.isArray(pred.game_predictions) ? pred.game_predictions : [];
      const gp = gamePreds.find(x => Number(x.game_number) === Number(live.gameNumber));
      if (!gp) return;

      // Ce joueur a un pronostic pour ce match (même si mauvais)
      delta[pred.player_id].hasPred = true;

      // Ce joueur avait-il prédit le bon vainqueur pour ce match ?
      if (gp.predicted_winner === projectedWinner) {
        const dd = state.doubleDowns.find(d => d.player_id === pred.player_id && d.series_id === sid);
        delta[pred.player_id].pts += dd ? ptsMW * 2 : ptsMW;
      }
    });
  }

  return delta;
}

// Temp state for in-progress predictions (survives re-renders)
const predTemp = {};
// Accordion open state for series page (survives re-renders)
const seriesPageOpen = {};
const editMode = {};
let skipNextSeriesRealtime = 0;
let skipNextGamesRealtime = 0;
let skipNextPredictionRealtime = 0;
let skipNextPlayersRealtime = 0;
let skipNextSettingsRealtime = 0;

