// ══════════════════════════════════════════════════
// AUTO-SYNC RÉSULTATS ESPN (12h45 lock anti-spoiler)
// ══════════════════════════════════════════════════

/**
 * Vérifie s'il est 12h45 ou plus en heure locale.
 */
function isAfterResultsTime() {
  const now = new Date();
  return now.getHours() > 12 || (now.getHours() === 12 && now.getMinutes() >= 45);
}

/**
 * Interroge ESPN pour un espnId donné et retourne le vainqueur (team1 ou team2)
 * si le match est officiellement terminé, sinon null.
 */
async function fetchEspnGameWinner(espnId, team1, team2) {
  try {
    const res = await fetch(`https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${espnId}`);
    if (!res.ok) return null;
    const data = await res.json();

    const headerComp = data.header?.competitions?.[0];
    if (!headerComp) return null;

    // Match terminé ?
    const completed = headerComp.status?.type?.completed === true
      || ['STATUS_FINAL', 'final'].includes(headerComp.status?.type?.name || '');
    if (!completed) return null;

    const homeTeam = headerComp.competitors?.find(c => c.homeAway === 'home');
    const awayTeam = headerComp.competitors?.find(c => c.homeAway === 'away');
    if (!homeTeam || !awayTeam) return null;

    const homeScore = Number(homeTeam.score || 0);
    const awayScore = Number(awayTeam.score || 0);
    if (homeScore === 0 && awayScore === 0) return null;

    // Identifier le vainqueur ESPN par son abréviation
    const winnerIsHome = homeScore > awayScore;
    const winnerAbbr = ((winnerIsHome ? homeTeam : awayTeam).team?.abbreviation || '').toUpperCase();

    // Faire correspondre avec team1 ou team2 via ESPN_ABBREV
    const abbr1 = (espnAbbrev(team1) || '').toUpperCase();
    const abbr2 = (espnAbbrev(team2) || '').toUpperCase();
    if (abbr1 && winnerAbbr === abbr1) return team1;
    if (abbr2 && winnerAbbr === abbr2) return team2;

    // Fallback : correspondance par nom court ESPN
    const winnerShort = ((winnerIsHome ? homeTeam : awayTeam).team?.shortDisplayName || '').toLowerCase();
    if (winnerShort && team1.toLowerCase().includes(winnerShort)) return team1;
    if (winnerShort && team2.toLowerCase().includes(winnerShort)) return team2;

    return null;
  } catch(e) {
    return null;
  }
}

/**
 * Cœur du sync pour une série donnée.
 * Utilise findEspnEventsForSeries (qui se base sur series.start_time, pas sur les matchs)
 * pour récupérer tous les espnId des matchs joués, puis vérifie lesquels sont terminés
 * mais pas encore enregistrés dans Supabase.
 * Retourne le nombre de matchs synchronisés.
 */
async function syncSeriesResults(series, forceSync = false) {
  const tag = `${series.team1} vs ${series.team2}`;
  if (!series.start_time) { _autoSyncLog.push({ ok:false, warn:true, msg:`⚠ ${tag} — pas de date de début` }); return 0; }
  if (series.status === 'finished') return 0;

  const games = state.games[series.id] || [];
  const pendingGames = games.filter(g => g.status !== 'finished');
  if (!pendingGames.length) return 0;

  // Vider le cache ESPN pour cette série pour forcer une nouvelle recherche
  if (forceSync) delete _espnSeriesCache[series.id];

  // findEspnEventsForSeriesSync cherche TOUS les matchs ESPN entre les deux équipes
  // depuis le début de la série jusqu'à aujourd'hui, sans se limiter aux finishedGames
  const espnEvents = await findEspnEventsForSeriesSync(series.id, series.team1, series.team2, series.start_time);
  if (!espnEvents.length) {
    _autoSyncLog.push({ ok:false, warn:true, msg:`⚠ ${tag} — aucun match trouvé sur ESPN` });
    return 0;
  }

  let syncCount = 0;

  for (const { gameNumber, espnId } of espnEvents) {
    // Trouver le match local correspondant
    const game = games.find(g => g.game_number === gameNumber);
    if (!game || game.status === 'finished') continue;

    const winner = await fetchEspnGameWinner(espnId, series.team1, series.team2);
    if (!winner) {
      _autoSyncLog.push({ ok:false, warn:true, msg:`⚠ ${tag} — Match ${gameNumber} (ESPN #${espnId}) : pas encore terminé ou vainqueur non identifié` });
      continue;
    }

    // Enregistrer dans Supabase
    const { error } = await sb.from('games').update({
      winner,
      status: 'finished'
    }).eq('id', game.id);

    if (error) {
      console.error('[AutoSync] Erreur Supabase:', error);
      _autoSyncLog.push({ ok:false, warn:false, msg:`✗ ${tag} — Match ${gameNumber} : erreur Supabase — ${error.message}` });
      continue;
    }

    syncCount++;
    _autoSyncLog.push({ ok:true, warn:false, msg:`✓ ${tag} — Match ${gameNumber} → ${winner}` });
    console.log(`[AutoSync] ✅ ${tag} — Match ${gameNumber} → ${winner}`);
  }

  if (syncCount > 0) {
    // Recharger et vérifier si la série est désormais terminée
    await loadSeries();
    const updated = state.series.find(s => s.id === series.id);
    if (updated && updated.status !== 'finished') {
      const allGames = state.games[series.id] || [];
      let w1 = 0, w2 = 0;
      allGames.filter(g => g.status === 'finished').forEach(g => {
        if (g.winner === series.team1) w1++;
        else if (g.winner === series.team2) w2++;
      });
      const seriesWinner = w1 >= 4 ? series.team1 : w2 >= 4 ? series.team2 : null;
      const seriesGamesCount = seriesWinner ? w1 + w2 : null;
      if (seriesWinner) {
        const snapshotBefore = new Set(state.series.filter(s => s.status === 'finished').map(s => s.id));
        await sb.from('series').update({
          series_winner: seriesWinner,
          series_games: seriesGamesCount,
          status: 'finished'
        }).eq('id', series.id);
        try { await sb.rpc('recalculate_points', { p_series_id: series.id }); } catch(e) {}
        await loadSeries();
        const freshSeries = state.series.find(s => s.id === series.id);
        if (freshSeries) await autoAdvanceToNextRound(freshSeries, seriesWinner);
        await loadSeries();
        await loadPredictions();
        computeLeaderboard();
        checkAndShowResultBanner(snapshotBefore);
        console.log(`[AutoSync] 🏆 Série terminée : ${seriesWinner} en ${seriesGamesCount}`);
      }
    }
  }

  return syncCount;
}

/**
 * Routine principale automatique.
 * Ne s'exécute qu'à partir de 12h45 (heure locale) — anti-spoiler.
 */
async function autoSyncGameResults() {
  if (!isAfterResultsTime()) {
    console.log('[AutoSync] Avant 12h45 — en attente');
    return;
  }

  _autoSyncLog = []; // reset log à chaque sync auto
  let totalSynced = 0;
  for (const series of state.series) {
    totalSynced += await syncSeriesResults(series);
  }

  if (totalSynced > 0) {
    computeLeaderboard();
    // Sauvegarder le snapshot de classement post-sync pour les flèches de dynamique
    _saveLeaderboardSnapshot();
    render();
    console.log(`[AutoSync] ${totalSynced} résultat(s) synchronisé(s)`);
  }

  _autoSyncLastRun = new Date();
  _autoSyncCount = totalSynced;
  _saveSyncState(_autoSyncLastRun.toISOString(), totalSynced, _autoSyncLog);
  _renderAdminSyncStatus();
}

// Persist sync state across refreshes
const _SYNC_KEY = 'nba26_last_sync';
function _saveSyncState(ts, count, log) {
  try { localStorage.setItem(_SYNC_KEY, JSON.stringify({ ts, count, log })); } catch(e) {}
}
function _loadSyncState() {
  try { return JSON.parse(localStorage.getItem(_SYNC_KEY) || 'null'); } catch(e) { return null; }
}
let _autoSyncLastRun = (() => { const s = _loadSyncState(); return s?.ts ? new Date(s.ts) : null; })();
let _autoSyncCount   = (() => { const s = _loadSyncState(); return s?.count ?? 0; })();
let _autoSyncLog     = (() => { const s = _loadSyncState(); return s?.log  ?? []; })();

function _renderAdminSyncStatus() {
  const el = document.getElementById('admin-sync-status');
  if (!el) return;
  if (!_autoSyncLastRun) {
    el.innerHTML = `<span style="color:var(--muted)">Jamais exécuté</span>`;
    return;
  }
  const t = _autoSyncLastRun.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const countHTML = _autoSyncCount > 0
    ? `<span style="color:var(--green)">✓ Dernier sync : ${t} — ${_autoSyncCount} résultat(s) enregistré(s)</span>`
    : `<span style="color:var(--muted)">Dernier sync : ${t} — aucun nouveau résultat</span>`;
  const logHTML = _autoSyncLog.length
    ? `<div style="margin-top:8px;font-size:11px;font-family:'DM Mono',monospace;background:rgba(0,0,0,0.25);border-radius:8px;padding:8px 10px;max-height:140px;overflow-y:auto;line-height:1.7">
        ${_autoSyncLog.map(l => `<div style="color:${l.ok ? 'var(--green)' : l.warn ? 'var(--amber)' : 'var(--red)'}">${l.msg}</div>`).join('')}
      </div>` : '';
  el.innerHTML = countHTML + logHTML;
}

/**
 * Lance le sync et programme la prochaine exécution à 12h46 le lendemain
 * si on est avant 12h45, ou dans 1h si on est déjà après 12h45.
 */
function scheduleAutoSync() {
  const now = new Date();

  // Calculer le prochain 12h46 : aujourd'hui si on est avant, demain sinon
  const target = new Date(now);
  target.setHours(12, 46, 0, 0);
  if (target <= now) {
    // On est déjà passé 12h46 aujourd'hui → viser demain
    target.setDate(target.getDate() + 1);
  }

  const delayMs = target - now;
  console.log(`[AutoSync] Prochain sync dans ${Math.round(delayMs/60000)} min (à 12h46)`);

  setTimeout(async () => {
    await autoSyncGameResults();
    scheduleAutoSync(); // re-programmer pour le lendemain
  }, delayMs);
}

