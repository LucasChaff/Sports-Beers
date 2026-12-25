// ══════════════════════════════════════════════════
// ACTIONS
// ══════════════════════════════════════════════════
async function createPlayer(name, pin) {
  const color = avatarColor(name);
  const pin_hash = await hashPin(pin);

  skipNextPlayersRealtime += 1;

  const { data, error } = await sb
    .from('players')
    .insert({ name, avatar_color: color, pin_hash })
    .select()
    .single();

  if (error) {
    console.error(error);
    skipNextPlayersRealtime = Math.max(0, skipNextPlayersRealtime - 1);
    toast('❌ ' + (error.message || 'Nom déjà pris ?'));
    return null;
  }

  return data;
}
async function verifyPin(player, pin) { return (await hashPin(pin))===player.pin_hash; }

async function uploadAvatar(file, playerId) {
  if (!file) return null;
  if (file.size > 3 * 1024 * 1024) { toast('❌ Image trop lourde (max 3 Mo)'); return null; }
  const ext = file.name.split('.').pop().toLowerCase();
  if (!['jpg','jpeg','png','webp','gif'].includes(ext)) { toast('❌ Format non supporté (jpg, png, webp)'); return null; }
  const path = `${playerId}/avatar.${ext}`;
  const { error } = await sb.storage.from('avatars').upload(path, file, { upsert: true });
  if (error) { console.error(error); toast('❌ Erreur upload photo : ' + error.message); return null; }
  const { data } = sb.storage.from('avatars').getPublicUrl(path);
  // Ajouter un timestamp pour forcer le rechargement de l'image (cache-bust)
  return data.publicUrl + '?t=' + Date.now();
}

async function saveAvatarUrl(playerId, url) {
  skipNextPlayersRealtime += 1;
  const { error } = await sb.from('players').update({ avatar_url: url }).eq('id', playerId);
  if (error) { skipNextPlayersRealtime = Math.max(0, skipNextPlayersRealtime - 1); console.error(error); return false; }
  return true;
}

// Déclencheur commun : ouvre le file picker et gère l'upload
function triggerAvatarUpload(playerId, onSuccess) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*';
  input.onchange = async () => {
    const file = input.files[0]; if (!file) return;
    toast('⏳ Upload en cours…');
    const url = await uploadAvatar(file, playerId);
    if (!url) return;
    const ok = await saveAvatarUrl(playerId, url);
    if (!ok) return toast('❌ Erreur sauvegarde');
    await loadPlayers();
    // Mettre à jour le currentPlayer en mémoire si c'est lui
    if (state.currentPlayer?.id === playerId) {
      state.currentPlayer = state.players.find(p => p.id === playerId) || state.currentPlayer;
      localStorage.setItem('nba26_player', JSON.stringify(state.currentPlayer));
    }
    computeLeaderboard();
    toast('✅ Photo mise à jour !');
    if (onSuccess) onSuccess();
    render();
  };
  input.click();
}

async function savePrediction(seriesId, seriesWinner, seriesGames, gamePredsList) {
  if (!state.currentPlayer) return false;

  const existing = myPred(seriesId);
  const payload = {
    player_id: state.currentPlayer.id,
    series_id: seriesId,
    predicted_series_winner: seriesWinner,
    predicted_series_games: Number(seriesGames),
    game_predictions: gamePredsList,
    updated_at: new Date().toISOString(),
    points_series_winner: 0,
    points_series_exact: 0,
    points_games: 0,
    total_points: 0,
  };

  skipNextPredictionRealtime += 1;

  let err;
  if (existing) {
    ({ error: err } = await sb.from('predictions').update(payload).eq('id', existing.id));
  } else {
    ({ error: err } = await sb.from('predictions').insert(payload));
  }

  if (err) {
    skipNextPredictionRealtime = Math.max(0, skipNextPredictionRealtime - 1);
    toast('❌ Erreur sauvegarde');
    return false;
  }

  await loadPredictions();
  computeLeaderboard();
  toast('✅ Pronostic enregistré !');
  return true;
}

// ── Map rounds to next round ──────────────────────────────────────
const ROUND_NEXT = {
  'Premier tour': 'Demi-finales',
  'Demi-finales': 'Finales de conférence',
  'Finales de conférence': 'Finales NBA',
};

// bracket_position : entier 1-30 encodant la position globale dans le bracket.
// Ouest 1er tour: 1-8 | Est 1er tour: 9-16 | Demi Ouest: 17-20 | Demi Est: 21-24
// Finale Ouest: 25-26 | Finale Est: 27-28 | Finales NBA: 29-30
// Table de routage dans ROUTING (forceAdvanceToNextRound / autoAdvanceToNextRound).

async function setSeriesResult(id, winner, games) {
  try {
    const { error: e1 } = await sb
      .from('series')
      .update({
        series_winner: winner,
        series_games: Number(games),
        status: 'finished'
      })
      .eq('id', id);

    if (e1) {
      console.error(e1);
      toast('❌ Erreur mise à jour série');
      return;
    }

    try { await sb.rpc('recalculate_points', { p_series_id: id }); } catch(e) { console.warn('RPC serie:', e); }

    // Snapshot AVANT reload pour détecter la nouvelle série finished
    const snapshotBefore = new Set(state.series.filter(s => s.status === 'finished').map(s => s.id));

    await loadSeries();
    const finishedSeries = state.series.find(s => s.id === id);
    if (finishedSeries) await autoAdvanceToNextRound(finishedSeries, winner);

    await loadSeries();
    await loadPredictions();
    computeLeaderboard();
    // Déclencher la bannière pour l'admin aussi (il ne reçoit pas son propre event realtime)
    checkAndShowResultBanner(snapshotBefore);
    // Sauter l'event realtime qui va arriver (bannière déjà affichée)
    skipNextSeriesRealtime += 1;
    render();
    toast('🏆 Résultat enregistré !');
  } catch (err) {
    console.error('setSeriesResult crash:', err);
    toast('❌ Erreur JS lors de la validation');
  }
}

async function setGameResult(gameId, seriesId, winner) {
  try {
    const { error } = await sb
      .from('games')
      .update({
        winner,
        status: 'finished'
      })
      .eq('id', gameId);

    if (error) {
      console.error(error);
      toast('❌ Erreur mise à jour match');
      return;
    }

    try { await sb.rpc('recalculate_points', { p_series_id: seriesId }); } catch(e) { console.warn('RPC match:', e); }

    await loadSeries();
    await loadPredictions();
    computeLeaderboard();

    // ── Auto-finish series if a team reaches 4 wins ──────────────
    const series = state.series.find(s => s.id === seriesId);
    if (series && series.status !== 'finished') {
      const allGames = state.games[seriesId] || [];
      const finishedGames = allGames.filter(g => g.status === 'finished');
      let wins1 = 0, wins2 = 0;
      finishedGames.forEach(g => {
        if (g.winner === series.team1) wins1++;
        else if (g.winner === series.team2) wins2++;
      });

      const winnerTeam = wins1 >= 4 ? series.team1 : wins2 >= 4 ? series.team2 : null;
      const totalGames = winnerTeam ? wins1 + wins2 : null;

      if (winnerTeam) {
        // Snapshot AVANT la mise à jour auto-finish
        const snapshotBefore = new Set(state.series.filter(s => s.status === 'finished').map(s => s.id));

        await sb.from('series').update({
          series_winner: winnerTeam,
          series_games: totalGames,
          status: 'finished'
        }).eq('id', seriesId);

        try { await sb.rpc('recalculate_points', { p_series_id: seriesId }); } catch(e) { console.warn('RPC auto-finish:', e); }

        // Reload series FIRST so autoAdvanceToNextRound reads fresh state
        await loadSeries();
        const freshSeries = state.series.find(s => s.id === seriesId);
        if (freshSeries) await autoAdvanceToNextRound(freshSeries, winnerTeam);

        await loadSeries();
        await loadPredictions();
        computeLeaderboard();
        // Bannière pour l'admin + skip l'event realtime qui arrive
        checkAndShowResultBanner(snapshotBefore);
        skipNextSeriesRealtime += 1;
        render();
        toast('🏆 ' + winnerTeam + ' remporte la série ! Passage au tour suivant.');
        return;
      }
    }

    render();
    toast('✅ Résultat du match enregistré');
  } catch (err) {
    console.error('setGameResult crash:', err);
    toast('❌ Erreur JS lors de la validation');
  }
}

async function create7Games(seriesId) {
  skipNextGamesRealtime += 7;
  const gamesPayload = Array.from({length: 7}, (_, i) => ({
    series_id: seriesId,
    game_number: i + 1,
    start_time: null,
    status: 'upcoming'
  }));
  const { error } = await sb.from('games').insert(gamesPayload);
  if (error) {
    skipNextGamesRealtime = Math.max(0, skipNextGamesRealtime - 7);
    console.warn('Erreur création matchs auto:', error);
  }
}

async function forceAdvanceToNextRound(seriesId, winner) {
  if (!confirm(`Forcer l'avancement de ${winner} au tour suivant ?`)) return;
  await loadSeries();
  const series = state.series.find(s => s.id === seriesId);
  if (!series) return toast('❌ Série introuvable');
  if (!winner) return toast('❌ Pas de vainqueur défini');

  const nextRound = ROUND_NEXT[series.round];
  if (!nextRound) return toast('❌ Pas de tour suivant');

  const winnerSeed = getTeamSeed(winner, series, winner === series.team1 ? 1 : 2);
  const srcPos = series.bracket_position;  // position 1-30

  if (!srcPos) return toast('❌ bracket_position manquante sur cette série — mets-la à jour dans Supabase');

  // ── TABLE DE ROUTAGE 1-30 ────────────────────────────────────────
  // Chaque position source → { destPos, isTeam1 }
  // isTeam1 = true  → le vainqueur va en team1 (slot haut) de la série cible
  // isTeam1 = false → team2 (slot bas)
  // ROUTING : position 1-30 de l'équipe → { dest: position de la série cible, isTeam1 }
  // Chaque série occupe 2 positions (team1 + team2).
  // Exemple : série "Premier tour Ouest #1" = pos 1 (team1) et pos 2 (team2)
  //           son vainqueur va en pos 17 (team1 de la demi Ouest #1)
  // Séries existantes : 1-2, 3-4, 5-6, 7-8 (Ouest R1) | 9-10, 11-12, 13-14, 15-16 (Est R1)
  //                     17-18, 19-20 (Demi Ouest) | 21-22, 23-24 (Demi Est)
  //                     25-26 (Finale Ouest) | 27-28 (Finale Est) | 29-30 (Finales NBA)
  const ROUTING = {
    // R1 Ouest (slots 1,3,5,7) → SF Ouest (17,19)
    1:  { dest: 17, isTeam1: true  },
    3:  { dest: 17, isTeam1: false },
    5:  { dest: 19, isTeam1: true  },
    7:  { dest: 19, isTeam1: false },
    // R1 Est (slots 9,11,13,15) → SF Est (21,23)
    9:  { dest: 21, isTeam1: true  },
    11: { dest: 21, isTeam1: false },
    13: { dest: 23, isTeam1: true  },
    15: { dest: 23, isTeam1: false },
    // SF Ouest (17,19) → CF Ouest (25)
    17: { dest: 25, isTeam1: true  },
    19: { dest: 25, isTeam1: false },
    // SF Est (21,23) → CF Est (27)
    21: { dest: 27, isTeam1: true  },
    23: { dest: 27, isTeam1: false },
    // CF → Finales NBA (29)
    25: { dest: 29, isTeam1: true  },
    27: { dest: 29, isTeam1: false },
    // Finales NBA → champion
    29: { dest: null, isTeam1: true  },
  };

  const route = ROUTING[srcPos];
  if (!route) return toast(`❌ Position ${srcPos} non reconnue dans le bracket`);
  if (!route.dest) return toast('🏆 Cette série est déjà la finale NBA !');

  const destPos = route.dest;
  const placeAsTeam1 = route.isTeam1;

  // ── Finales NBA (dest 29 ou 30) ─────────────────────────────────
  const isNBAFinals = destPos === 29 || destPos === 30;
  if (isNBAFinals) {
    const existingFinals = state.series.find(s => s.round === 'Finales NBA');
    skipNextSeriesRealtime += 1;
    if (existingFinals) {
      const upd = placeAsTeam1
        ? { team1: winner, team1_seed: winnerSeed ?? null }
        : { team2: winner, team2_seed: winnerSeed ?? null };
      await sb.from('series').update(upd).eq('id', existingFinals.id);
    } else {
      const { data: newS } = await sb.from('series').insert({
        team1: placeAsTeam1 ? winner : 'À déterminer',
        team2: placeAsTeam1 ? 'À déterminer' : winner,
        team1_seed: placeAsTeam1 ? (winnerSeed ?? null) : null,
        team2_seed: placeAsTeam1 ? null : (winnerSeed ?? null),
        round: 'Finales NBA', conference: '—', status: 'upcoming',
        bracket_position: destPos
      }).select().single();
      if (newS) await create7Games(newS.id);
    }
    await loadSeries(); render(); toast('✅ ' + winner + ' avancé aux Finales NBA !');
    return;
  }

  // ── Chercher ou créer la série cible ────────────────────────────
  const conf = series.conference;
  const targetSeries = state.series.find(s => s.bracket_position === destPos);

  skipNextSeriesRealtime += 1;
  if (targetSeries) {
    const upd = placeAsTeam1
      ? { team1: winner, team1_seed: winnerSeed ?? null }
      : { team2: winner, team2_seed: winnerSeed ?? null };
    const { error: updErr } = await sb.from('series').update(upd).eq('id', targetSeries.id);
    if (updErr) { skipNextSeriesRealtime = Math.max(0, skipNextSeriesRealtime - 1); return toast('❌ Erreur update : ' + updErr.message); }
  } else {
    // Créer la série cible
    const payload = {
      round: nextRound, conference: conf, status: 'upcoming',
      bracket_position: destPos, start_time: null,
      team1: placeAsTeam1 ? winner : 'À déterminer',
      team2: placeAsTeam1 ? 'À déterminer' : winner,
      team1_seed: placeAsTeam1 ? (winnerSeed ?? null) : null,
      team2_seed: placeAsTeam1 ? null : (winnerSeed ?? null),
    };
    console.log('[Force] INSERT payload:', JSON.stringify(payload));
    const { data: newS, error: insErr } = await sb.from('series').insert(payload).select().single();
    if (insErr) { skipNextSeriesRealtime = Math.max(0, skipNextSeriesRealtime - 1); return toast('❌ Erreur insert : ' + insErr.message); }
    if (newS) await create7Games(newS.id);
  }

  await loadSeries(); render(); toast('✅ ' + winner + ' avancé au tour suivant !');
}

async function autoAdvanceToNextRound(series, winnerTeam) {
  const nextRound = ROUND_NEXT[series.round];
  if (!nextRound) return;

  const winnerSeed = getTeamSeed(winnerTeam, series, winnerTeam === series.team1 ? 1 : 2);
  const srcPos = series.bracket_position;

  if (!srcPos) { console.warn('[AutoAdvance] bracket_position manquante sur série', series.id); return; }

  const ROUTING = {
    // R1 Ouest (slots 1,3,5,7) → SF Ouest (17,19)
    1:  { dest: 17, isTeam1: true  },
    3:  { dest: 17, isTeam1: false },
    5:  { dest: 19, isTeam1: true  },
    7:  { dest: 19, isTeam1: false },
    // R1 Est (slots 9,11,13,15) → SF Est (21,23)
    9:  { dest: 21, isTeam1: true  },
    11: { dest: 21, isTeam1: false },
    13: { dest: 23, isTeam1: true  },
    15: { dest: 23, isTeam1: false },
    // SF Ouest (17,19) → CF Ouest (25)
    17: { dest: 25, isTeam1: true  },
    19: { dest: 25, isTeam1: false },
    // SF Est (21,23) → CF Est (27)
    21: { dest: 27, isTeam1: true  },
    23: { dest: 27, isTeam1: false },
    // CF → Finales NBA (29)
    25: { dest: 29, isTeam1: true  },
    27: { dest: 29, isTeam1: false },
  };

  const route = ROUTING[srcPos];
  if (!route || !route.dest) return;

  const destPos = route.dest;
  const placeAsTeam1 = route.isTeam1;
  const isNBAFinals = destPos === 29 || destPos === 30;
  const conf = isNBAFinals ? '—' : series.conference;

  // 1. Cherche par bracket_position exacte
  let targetSeries = state.series.find(s => s.bracket_position === destPos);

  // 2. Fallback : cherche une série "À déterminer" du bon round+conférence
  //    (cas des séries créées manuellement sans bracket_position)
  if (!targetSeries) {
    const tbdCandidates = state.series.filter(s =>
      s.round === nextRound &&
      s.conference === conf &&
      s.bracket_position == null &&
      (s.team1 === 'À déterminer' || s.team2 === 'À déterminer')
    );
    if (tbdCandidates.length === 1) {
      targetSeries = tbdCandidates[0];
    } else if (tbdCandidates.length > 1) {
      // Plusieurs candidats : prendre celui qui a le bon slot vide
      targetSeries = tbdCandidates.find(s =>
        placeAsTeam1 ? s.team1 === 'À déterminer' : s.team2 === 'À déterminer'
      ) || tbdCandidates[0];
    }
    // Si on a trouvé via fallback, assigner la bracket_position correcte
    if (targetSeries) {
      await sb.from('series').update({ bracket_position: destPos }).eq('id', targetSeries.id);
      targetSeries = { ...targetSeries, bracket_position: destPos };
    }
  }

  // Vérifier si l'équipe est déjà dans le bon slot de la série cible (éviter les doublons)
  if (targetSeries) {
    const alreadyPlaced = placeAsTeam1
      ? targetSeries.team1 === winnerTeam
      : targetSeries.team2 === winnerTeam;
    if (alreadyPlaced) return;
  }

  skipNextSeriesRealtime += 1;
  if (targetSeries) {
    const upd = placeAsTeam1
      ? { team1: winnerTeam, team1_seed: winnerSeed ?? null }
      : { team2: winnerTeam, team2_seed: winnerSeed ?? null };
    await sb.from('series').update(upd).eq('id', targetSeries.id);
  } else {
    const payload = {
      round: nextRound, conference: conf, status: 'upcoming',
      bracket_position: destPos, start_time: null,
      team1: placeAsTeam1 ? winnerTeam : 'À déterminer',
      team2: placeAsTeam1 ? 'À déterminer' : winnerTeam,
      team1_seed: placeAsTeam1 ? (winnerSeed ?? null) : null,
      team2_seed: placeAsTeam1 ? null : (winnerSeed ?? null),
    };
    const { data: newS } = await sb.from('series').insert(payload).select().single();
    if (newS) await create7Games(newS.id);
  }
}


async function updateSeriesStartTime(seriesId, isoStartTime) {
  skipNextSeriesRealtime += 1;

  const { error } = await sb
    .from('series')
    .update({ start_time: isoStartTime || null })
    .eq('id', seriesId);

  if (error) {
    console.error(error);
    skipNextSeriesRealtime = Math.max(0, skipNextSeriesRealtime - 1);
    return toast(`❌ Erreur mise à jour date série : ${error.message}`);
  }

  await loadSeries();
  render();
  toast('✅ Date de début mise à jour');
}

async function lockSeries(id) {
  await sb.from('series').update({status:'locked'}).eq('id',id);
  await loadSeries(); render(); toast('🔒 Série verrouillée');
}
async function deleteSeries(id) {
  if (!confirm('Supprimer cette série et tous ses pronostics ?')) return;

  // On ignore les events realtime déclenchés par CETTE suppression locale
  skipNextPredictionRealtime += 1;
  skipNextGamesRealtime += 1;
  skipNextSeriesRealtime += 1;

  const { error: e1 } = await sb.from('predictions').delete().eq('series_id', id);
  if (e1) {
    console.error(e1);
    skipNextPredictionRealtime = Math.max(0, skipNextPredictionRealtime - 1);
    skipNextGamesRealtime = Math.max(0, skipNextGamesRealtime - 1);
    skipNextSeriesRealtime = Math.max(0, skipNextSeriesRealtime - 1);
    return toast(`❌ Erreur suppression pronostics : ${e1.message}`);
  }

  const { error: e2 } = await sb.from('games').delete().eq('series_id', id);
  if (e2) {
    console.error(e2);
    skipNextGamesRealtime = Math.max(0, skipNextGamesRealtime - 1);
    skipNextSeriesRealtime = Math.max(0, skipNextSeriesRealtime - 1);
    return toast(`❌ Erreur suppression matchs : ${e2.message}`);
  }

  const { error: e3 } = await sb.from('series').delete().eq('id', id);
  if (e3) {
    console.error(e3);
    skipNextSeriesRealtime = Math.max(0, skipNextSeriesRealtime - 1);
    return toast(`❌ Erreur suppression série : ${e3.message}`);
  }

  await loadSeries();
  await loadPredictions();
  computeLeaderboard();
  render();
  toast('🗑 Série supprimée');
}
async function addSeries(t1, t2, round, conf, startTime) {
  skipNextSeriesRealtime += 1;

  // Récupérer automatiquement les seeds depuis la table team_seeds (pour avantage terrain uniquement)
  const seed1 = state.teamSeeds[t1] ?? null;
  const seed2 = state.teamSeeds[t2] ?? null;

  // Attribuer la bracket_position globale correcte selon le ROUTING
  // Positions fixes : R1 Ouest 1-8, R1 Est 9-16, SF Ouest 17-20, SF Est 21-24, CF Ouest 25-26, CF Est 27-28, Finales 29
  const POSITION_SLOTS = {
    'Premier tour':            { 'Ouest': [1,3,5,7],  'Est': [9,11,13,15]  },
    'Demi-finales':            { 'Ouest': [17,19],    'Est': [21,23]        },
    'Finales de conférence':   { 'Ouest': [25],       'Est': [27]           },
    'Finales NBA':             { '—': [29]                                  },
  };

  const slots = POSITION_SLOTS[round]?.[conf] ?? [];
  const existingInRound = state.series.filter(s => s.round === round && s.conference === conf);
  const usedPositions = existingInRound.map(s => s.bracket_position).filter(p => p != null);
  const bracketPos = slots.find(p => !usedPositions.includes(p)) ?? null;

  const insertPayload = {
    team1: t1,
    team2: t2,
    round,
    conference: conf,
    start_time: startTime || null,
    status: 'upcoming'
  };
  if (seed1 != null) insertPayload.team1_seed = Number(seed1);
  if (seed2 != null) insertPayload.team2_seed = Number(seed2);
  insertPayload.bracket_position = bracketPos;

  const { data: newSeries, error } = await sb.from('series').insert(insertPayload).select().single();

  if (error) {
    skipNextSeriesRealtime = Math.max(0, skipNextSeriesRealtime - 1);
    return toast(`❌ Erreur ajout série : ${error.message}`);
  }

  // Auto-create 7 games
  if (newSeries) await create7Games(newSeries.id);

  await loadSeries();
  render();
  toast('✅ Série ajoutée avec 7 matchs');
}
async function addGame(seriesId, gameNumber, startTime) {
  skipNextGamesRealtime += 1;

  const { error } = await sb.from('games').insert({
    series_id: seriesId,
    game_number: gameNumber,
    start_time: startTime || null,
    status: 'upcoming'
  });

  if (error) {
    skipNextGamesRealtime = Math.max(0, skipNextGamesRealtime - 1);
    return toast(`❌ Erreur ajout match : ${error.message}`);
  }

  await loadSeries();
  render();
  toast('✅ Match ajouté');
}
async function saveSettings(updates) {
  const entries = Object.entries(updates);
  skipNextSettingsRealtime += entries.length;

  for (const [k, v] of entries) {
    const { error } = await sb
      .from('settings')
      .update({ value: JSON.stringify(v) })
      .eq('key', k);

    if (error) {
      console.error(error);
      skipNextSettingsRealtime = Math.max(0, skipNextSettingsRealtime - 1);
      return toast(`❌ Erreur sauvegarde paramètre : ${error.message}`);
    }
  }

  state.settings = {};
  await loadSettings();
  computeLeaderboard();
  render();
  toast('✅ Sauvegardé');

  // Flash visuel sur les champs de sécurité pour confirmer la sauvegarde
  ['s-admin-code', 's-league-create-code'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.transition = 'border-color .2s, box-shadow .2s';
    el.style.borderColor = 'var(--green)';
    el.style.boxShadow = '0 0 0 3px rgba(29,185,84,0.2)';
    setTimeout(() => {
      el.style.borderColor = '';
      el.style.boxShadow = '';
    }, 2000);
  });
}
async function adminDeletePlayer(pid, name) {
  if (!confirm(`Supprimer "${name}" et tous ses pronostics ?`)) return;

  skipNextPredictionRealtime += 1;
  skipNextPlayersRealtime += 1;

  const { error: e1 } = await sb.from('predictions').delete().eq('player_id', pid);
  if (e1) {
    console.error(e1);
    skipNextPredictionRealtime = Math.max(0, skipNextPredictionRealtime - 1);
    skipNextPlayersRealtime = Math.max(0, skipNextPlayersRealtime - 1);
    return toast(`❌ Erreur suppression pronostics : ${e1.message}`);
  }

  const { error: e2 } = await sb.from('players').delete().eq('id', pid);
  if (e2) {
    console.error(e2);
    skipNextPlayersRealtime = Math.max(0, skipNextPlayersRealtime - 1);
    return toast(`❌ Erreur suppression joueur : ${e2.message}`);
  }

  await loadPlayers();
  await loadPredictions();
  computeLeaderboard();
  render();
  toast(`🗑 ${name} supprimé`);
}
async function adminResetPin(pid, name) {
  if (!confirm(`Remettre le PIN de ${name} à zéro ? Il devra en créer un nouveau à sa prochaine connexion.`)) return;

  skipNextPlayersRealtime += 1;

  const { error } = await sb
    .from('players')
    .update({ pin_hash: '' })
    .eq('id', pid);

  if (error) {
    console.error(error);
    skipNextPlayersRealtime = Math.max(0, skipNextPlayersRealtime - 1);
    return toast(`❌ Erreur reset PIN : ${error.message}`);
  }

  await loadPlayers();
  render();
  toast(`✅ PIN de ${name} remis à zéro`);
}

