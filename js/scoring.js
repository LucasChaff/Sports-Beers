// ══════════════════════════════════════════════════
// DOUBLE DOWN LOGIC
// ══════════════════════════════════════════════════
function getDoubleDown(playerId, seriesId) {
  return state.doubleDowns.find(d => d.player_id === playerId && d.series_id === seriesId);
}
function myDoubleDown(seriesId) {
  if (!state.currentPlayer) return null;
  return getDoubleDown(state.currentPlayer.id, seriesId);
}
// Returns the double down the current player used anywhere in the tournament
function myDoubleDownForRound(round) {
  // kept for compatibility — now checks the whole tournament
  if (!state.currentPlayer) return null;
  return state.doubleDowns.find(d => d.player_id === state.currentPlayer.id) || null;
}
// Has the current player already used their (unique) double down on a different series?
function doubleDownUsedElsewhere(round, seriesId) {
  if (!state.currentPlayer) return false;
  return state.doubleDowns.some(d => d.player_id === state.currentPlayer.id && d.series_id !== seriesId);
}

async function toggleDoubleDown(seriesId) {
  if (!state.currentPlayer) return;
  const s = state.series.find(x => x.id === seriesId);
  if (!s) return;
  if (isLockedSeriesForMyPick(s)) { toast('🔒 Série verrouillée, impossible de modifier.'); return; }

  const existing = myDoubleDown(seriesId);

  if (existing) {
    // Remove it
    const { error } = await sb.from('double_down').delete().eq('id', existing.id);
    if (error) { toast('❌ Erreur suppression bonus'); return; }
    toast('↩️ Bonus risqué retiré');
  } else {
    // Check quota: only 1 per round
    if (doubleDownUsedElsewhere(s.round, seriesId)) {
      toast('⚠️ Tu as déjà utilisé ton bonus risqué pour ce tournoi !');
      return;
    }
    const { error } = await sb.from('double_down').insert({
      player_id: state.currentPlayer.id,
      series_id: seriesId,
      playoff_round: s.round
    });
    if (error) { toast('❌ Erreur activation bonus'); return; }
    toast('🎲 Bonus risqué activé ! Tes points seront doublés si tu as raison.');
  }

  await loadDoubleDowns();
  computeLeaderboard();
  render();
}

// ── BUG FIX: compute leaderboard client-side so it's always fresh ──
function computeLeaderboard() {
  const ptsMvpR1 = Number(state.settings['points_mvp_premier_tour'] ?? 1);
  const ptsMvpSF = Number(state.settings['points_mvp_demi_finales'] ?? 2);
  const ptsMvpCF = Number(state.settings['points_mvp_finales_conference'] ?? 4);
  const ptsMvpFN = Number(state.settings['points_mvp_finales_nba'] ?? 8);
  const actualMvp = String(state.settings['actual_mvp'] ?? '').trim().toLowerCase();
  const ptsChampR1 = Number(state.settings['points_champion_premier_tour'] ?? 1);
  const ptsChampSF = Number(state.settings['points_champion_demi_finales'] ?? 2);
  const ptsChampCF = Number(state.settings['points_champion_finales_conference'] ?? 4);
  const ptsChampFN = Number(state.settings['points_champion_finales_nba'] ?? 8);
  const actualChampion = String(state.settings['actual_champion'] ?? '').trim().toLowerCase();

  const map = {};

  state.players.forEach(p => {
    map[p.id] = {
      id: p.id,
      name: p.name,
      avatar_color: p.avatar_color,
      avatar_url: p.avatar_url || null,
      total_points: 0,
      points_series_winner: 0,
      points_series_exact: 0,
      points_games: 0,
      points_mvp: 0,
      points_champion: 0,
      predictions_count: 0,
      correct_predictions: 0,
      correct_games: 0,
      total_games_predicted: 0
    };
  });

  state.predictions.forEach(pred => {
    const entry = map[pred.player_id];
    if (!entry) return;

    entry.predictions_count++;

    const s = state.series.find(x => x.id === pred.series_id);
    if (!s) return;

    const roundPoints = getRoundPoints(s.round);
    const ptsMW = roundPoints.match;
    const ptsSW = roundPoints.series;
    const ptsSE = roundPoints.exact;

    let sw = 0;
    let se = 0;
    let sg = 0;

    const seriesGames = state.games[s.id] || [];
    const gamePreds = Array.isArray(pred.game_predictions) ? pred.game_predictions : [];

    seriesGames.forEach(g => {
      if (g.status !== 'finished' || !g.winner) return;

      const gp = gamePreds.find(x => Number(x.game_number) === Number(g.game_number));
      if (gp && gp.predicted_winner === g.winner) {
        sg += ptsMW;
      }
    });

    if (s.status === 'finished' && s.series_winner) {
      if (pred.predicted_series_winner === s.series_winner) {
        sw = ptsSW;

        if (Number(pred.predicted_series_games) === Number(s.series_games)) {
          se = ptsSE;
        }
      }
    }

    // correct_predictions = séries correctement prédites (gagnant de série)
    if (sw > 0) {
      entry.correct_predictions++;
    }
    // correct_games = matchs individuels correctement prédits
    seriesGames.forEach(g => {
      if (g.status !== 'finished' || !g.winner) return;
      const gp = gamePreds.find(x => Number(x.game_number) === Number(g.game_number));
      if (gp) entry.total_games_predicted++;
      if (gp && gp.predicted_winner === g.winner) entry.correct_games++;
    });

    // Double down: si activé sur cette série → double sg toujours, sw/se seulement si vainqueur correct
    const dd = state.doubleDowns.find(d => d.player_id === pred.player_id && d.series_id === s.id);
    if (dd) {
      sg = sg * 2;
      if (sw > 0) {
        sw = sw * 2;
        se = se * 2;
      }
    }

    entry.points_games += sg;
    entry.points_series_winner += sw;
    entry.points_series_exact += se;
    entry.total_points += sg + sw + se;
  });

  state.mvpPredictions.forEach(pred => {
    const entry = map[pred.player_id];
    if (!entry) return;
    if (!actualMvp) return;

    const predictedMvp = String(pred.predicted_mvp ?? '').trim().toLowerCase();
    if (!predictedMvp) return;
    if (predictedMvp !== actualMvp) return;

    let pts = 0;

    if (pred.playoff_round === 'Premier tour') pts = ptsMvpR1;
    else if (pred.playoff_round === 'Demi-finales') pts = ptsMvpSF;
    else if (pred.playoff_round === 'Finales de conférence') pts = ptsMvpCF;
    else if (pred.playoff_round === 'Finales NBA') pts = ptsMvpFN;

    entry.points_mvp += pts;
    entry.total_points += pts;

    if (pts > 0) {
      entry.correct_predictions++;
    }
  });

  state.championPredictions.forEach(pred => {
    const entry = map[pred.player_id];
    if (!entry) return;
    if (!actualChampion) return;
    const predicted = String(pred.predicted_champion ?? '').trim().toLowerCase();
    if (!predicted || predicted !== actualChampion) return;
    let pts = 0;
    if (pred.playoff_round === 'Premier tour') pts = ptsChampR1;
    else if (pred.playoff_round === 'Demi-finales') pts = ptsChampSF;
    else if (pred.playoff_round === 'Finales de conférence') pts = ptsChampCF;
    else if (pred.playoff_round === 'Finales NBA') pts = ptsChampFN;
    entry.points_champion += pts;
    entry.total_points += pts;
    if (pts > 0) entry.correct_predictions++;
  });

  state.leaderboard = Object.values(map).sort((a, b) => b.total_points - a.total_points);
}

