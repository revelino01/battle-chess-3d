import { createGame } from './core/game.js';
import { createBoardView } from './core/boardView.js';
import { createUI } from './core/ui.js';
import { createAIClient } from './core/ai/client.js';
import { LOAD_ERROR_MESSAGES, createLoadingController } from './core/loading.js';
import {
  loadGameChoice,
  loadGraphics,
  loadPieceSymbols,
  nextGraphics,
  saveGameChoice,
  saveGraphics,
  savePieceSymbols,
} from './core/settings.js';
import { createSound } from './core/sound.js';
import { createFightDirector } from './fights/index.js';

window.__bc3dMarkBooted?.();
performance.mark?.('bc3d:boot');

const canvas = document.getElementById('board-canvas');
const stage = canvas.parentElement;
// While working on the game, a position can be given in the address: ?fen=…
const game = createGame(import.meta.env.DEV ? new URLSearchParams(location.search).get('fen') ?? undefined : undefined);
const aiClient = createAIClient();
const sound = createSound();

const savedChoice = loadGameChoice();

let selectedSquare = null;
let selectedMoves = [];
let animating = false;
let fightActive = false;
let fastMode = false;
let loading = true;
let graphics = loadGraphics();
let pieceSymbols = loadPieceSymbols();

let gameMode = savedChoice.mode;
let computerLevel = savedChoice.level;
let playerSideChoice = savedChoice.side;
let playerColor = 'w';
let computerColor = null;
let aiThinking = false;
let aiError = null;
let newGameDialogOpen = false;
let menuOpen = false;
let searchGeneration = 0;

let boardView = null;
let director = null;

const ui = createUI({
  onNewGame: handleNewGame,
  onUndo: handleUndo,
  onFlipBoard: handleFlipBoard,
  onSkipFight: handleSkipFight,
  onToggleFastMode: handleToggleFastMode,
  onToggleSound: handleToggleSound,
  onChangeSoundVolume: handleChangeSoundVolume,
  onToggleMusic: handleToggleMusic,
  onChangeMusicVolume: handleChangeMusicVolume,
  onChangeGraphics: handleChangeGraphics,
  onResetView: handleResetView,
  onTogglePieceSymbols: handleTogglePieceSymbols,
  onRetryAI: handleRetryAI,
  onRetryLoad: handleRetryLoad,
  onPlayWithShapes: handlePlayWithShapes,
  onMenuOpenChange: handleMenuOpenChange,
});

const loadingController = createLoadingController({
  onChange: ui.renderLoading,
});

let loadAttempt = 0;
let expectTimer = null;

function measureViewInsets() {
  if (!stage || !ui.isPhoneLayout()) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const stageRect = stage.getBoundingClientRect();
  if (stageRect.width <= 0 || stageRect.height <= 0) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const isShortLandscape =
    stageRect.height <= 540 && stageRect.width > stageRect.height;

  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const hud = document.getElementById('mobile-hud');
  const lastMove = document.getElementById('btn-last-move');
  const actions = document.getElementById('mobile-actions');

  const rectOf = (el) => {
    if (!el || el.hidden) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : null;
  };

  const hudRect = rectOf(hud);
  const lastRect = rectOf(lastMove);
  const actionsRect = rectOf(actions);

  if (isShortLandscape) {
    if (hudRect) insets.left = Math.max(insets.left, hudRect.right - stageRect.left);
    if (lastRect) insets.left = Math.max(insets.left, lastRect.right - stageRect.left);
    if (actionsRect) insets.right = Math.max(insets.right, stageRect.right - actionsRect.left);
  } else {
    if (hudRect) insets.top = Math.max(insets.top, hudRect.bottom - stageRect.top);
    if (lastRect) insets.bottom = Math.max(insets.bottom, stageRect.bottom - lastRect.top);
    if (actionsRect) insets.bottom = Math.max(insets.bottom, stageRect.bottom - actionsRect.top);
  }
  return insets;
}

let insetRaf = null;
function scheduleInsetSync() {
  if (!boardView || insetRaf !== null) return;
  insetRaf = window.requestAnimationFrame(() => {
    insetRaf = null;
    boardView.setViewInsets(measureViewInsets());
  });
}

function handleMenuOpenChange(open) {
  menuOpen = Boolean(open);
  boardView.cancelPendingPointer();
}

function isComputerTurn() {
  return (
    gameMode === 'computer' &&
    !game.status().isGameOver &&
    game.turn() === computerColor
  );
}

function canPlayerUndo(history = game.history()) {
  if (gameMode === 'computer') {
    return history.some((m) => m.color === playerColor);
  }
  return history.length > 0;
}

function cancelAISearch() {
  searchGeneration += 1;
  aiThinking = false;
  aiClient.cancel();
}

function refreshHighlights() {
  const st = game.status();
  const checkSquare = st.isCheck ? game.findKing(st.turn) : null;
  boardView.setHighlights({
    selected: selectedSquare,
    legalMoves: selectedMoves,
    lastMove: game.lastMove(),
    checkSquare,
  });
}

function clearSelection() {
  selectedSquare = null;
  selectedMoves = [];
}

function syncUI() {
  const history = game.history();
  ui.updateStatus(game.status(), {
    mode: gameMode,
    level: computerLevel,
    playerColor,
    computerColor,
    aiThinking,
    aiError,
  });
  ui.updateMoveList(history);
  ui.updateControls({
    animating,
    fightActive,
    canUndo: canPlayerUndo(history),
    fastMode,
    soundMuted: sound.isMuted(),
    soundVolume: sound.getSoundVolume(),
    musicEnabled: sound.isMusicEnabled(),
    musicVolume: sound.getMusicVolume(),
    graphics,
    pieceSymbols,
    loading,
    aiThinking,
    aiError,
  });
  scheduleInsetSync();
}

function syncAll() {
  refreshHighlights();
  syncUI();
}

/** Tell the director who may fight next, so that their detailed models are ready first. */
function announceFights(first = []) {
  if (loading || !director.expect) return;
  const keys = [];
  const add = (move) => {
    if (!move.captured) return;
    keys.push(move.color + move.piece, (move.color === 'w' ? 'b' : 'w') + move.captured);
  };
  first.forEach(add);
  for (const row of game.board()) {
    for (const cell of row) {
      if (cell && cell.color === game.turn()) game.legalMoves(cell.square).forEach(add);
    }
  }
  director.expect([...new Set(keys)]);
}

async function maybeStartComputerMove() {
  if (loading || animating || newGameDialogOpen || aiThinking || aiError) return;
  if (!isComputerTurn()) return;

  const gen = ++searchGeneration;
  aiThinking = true;
  clearSelection();
  syncAll();

  const payload = {
    initialFen: game.initialFen(),
    moves: game.history().map((m) =>
      m.promotion
        ? { from: m.from, to: m.to, promotion: m.promotion }
        : { from: m.from, to: m.to },
    ),
    level: computerLevel,
  };

  try {
    const result = await aiClient.requestMove(payload);
    if (result.cancelled || gen !== searchGeneration) return;
    if (loading || animating || newGameDialogOpen || !isComputerTurn()) {
      aiThinking = false;
      syncAll();
      return;
    }

    if (!result.move) {
      aiThinking = false;
      syncAll();
      return;
    }

    const wantedPromo = result.move.promotion ?? null;
    const legal = game
      .legalMoves(result.move.from)
      .find(
        (m) =>
          m.to === result.move.to &&
          (m.promotion ?? null) === wantedPromo,
      );
    if (!legal) {
      throw new Error('Computer returned an illegal move.');
    }

    aiThinking = false;
    const moveInput = legal.promotion
      ? { from: legal.from, to: legal.to, promotion: legal.promotion }
      : { from: legal.from, to: legal.to };
    await executeMove(moveInput);
  } catch (err) {
    if (gen !== searchGeneration) return;
    console.error('Computer move failed:', err);
    aiThinking = false;
    aiError = err?.message || 'Computer move failed.';
    syncAll();
  }
}

async function executeMove(moveInput) {
  const move = game.move(moveInput);
  if (!move) return;

  clearSelection();
  animating = true;
  boardView.setInputLocked(true);
  boardView.setHighlights({
    selected: null,
    legalMoves: [],
    lastMove: move,
    checkSquare: null,
  });
  syncUI();

  if (move.captured) {
    const attackerObj = boardView.getPieceObject(move.from);
    const victimObj = boardView.getPieceObject(move.capturedSquare);
    const victimColor = move.color === 'w' ? 'b' : 'w';
    const cameraSnap = boardView.snapshotCamera();

    fightActive = true;
    sound.setFightActive(true);
    boardView.beginCapture();
    syncUI();

    let failed = false;
    try {
      await director.playCapture({
        attacker: {
          type: move.piece,
          color: move.color,
          square: move.from,
          object: attackerObj,
        },
        victim: {
          type: move.captured,
          color: victimColor,
          square: move.capturedSquare,
          object: victimObj,
        },
        to: move.to,
        isEnPassant: move.isEnPassant,
        promotion: move.promotion,
      });
    } catch (err) {
      failed = true;
      console.error('Fight director playCapture failed:', err);
    } finally {
      fightActive = false;
      sound.setFightActive(false);
      boardView.finalizeCapture(move, victimObj, cameraSnap, { failed });
    }
  } else {
    try {
      await boardView.animateNonCaptureMove(move, { fastMode });
      sound.play('move');
    } catch (err) {
      console.error('Move animation failed:', err);
      boardView.syncFromBoard(game.board());
    }
  }

  animating = false;
  boardView.setInputLocked(false);
  syncAll();

  const nextStatus = game.status();
  if (nextStatus.isGameOver) {
    sound.play('end');
  } else if (nextStatus.isCheck) {
    sound.play('check');
  }
  announceFights();

  maybeStartComputerMove();
}

async function handleSquareClick(clicked, groundSquare) {
  if (animating || loading || aiThinking || newGameDialogOpen || menuOpen) return;
  if (game.status().isGameOver) return;
  if (isComputerTurn()) return;

  // The selected piece, or an enemy that cannot be taken, can hide a legal square behind it;
  // favour the move there.
  const inTheWay =
    clicked === selectedSquare ||
    (game.get(clicked)?.color !== game.turn() && !selectedMoves.some((m) => m.to === clicked));
  const hidesLegalMove = inTheWay && selectedMoves.some((m) => m.to === groundSquare);
  const square = hidesLegalMove ? groundSquare : clicked;

  if (selectedSquare) {
    if (square === selectedSquare) {
      clearSelection();
      refreshHighlights();
      return;
    }

    const matching = selectedMoves.filter((m) => m.to === square);
    if (matching.length > 0) {
      const needsPromotion = matching.some((m) => m.promotion !== null);
      if (needsPromotion) {
        const from = selectedSquare;
        const chosen = await ui.choosePromotion(game.turn());
        if (
          !chosen ||
          animating ||
          loading ||
          aiThinking ||
          newGameDialogOpen ||
          menuOpen ||
          isComputerTurn()
        ) {
          return;
        }
        await executeMove({ from, to: square, promotion: chosen });
      } else {
        await executeMove({ from: selectedSquare, to: square });
      }
      return;
    }
  }

  const piece = game.get(square);
  if (
    piece &&
    piece.color === game.turn() &&
    (gameMode !== 'computer' || piece.color === playerColor)
  ) {
    selectedSquare = square;
    selectedMoves = game.legalMoves(square);
    sound.play('select');
    refreshHighlights();
    if (selectedMoves.some((m) => m.captured)) announceFights(selectedMoves);
  } else if (selectedSquare) {
    clearSelection();
    refreshHighlights();
  }
}

async function openNewGameDialog({ isStartScreen = false } = {}) {
  if (animating || loading || newGameDialogOpen) return;

  ui.cancelPromotion();
  const wasThinking = aiThinking;
  cancelAISearch();
  newGameDialogOpen = true;
  syncAll();

  const choice = await ui.chooseNewGame({
    mode: gameMode,
    level: computerLevel,
    side: playerSideChoice,
    isStartScreen,
  });
  newGameDialogOpen = false;

  if (!choice) {
    if (wasThinking || (isComputerTurn() && !aiError)) {
      maybeStartComputerMove();
    } else {
      syncAll();
    }
    return;
  }

  saveGameChoice(choice);
  cancelAISearch();
  aiError = null;
  clearSelection();

  gameMode = choice.mode === 'computer' ? 'computer' : 'two-player';
  computerLevel = choice.level;
  playerSideChoice = choice.side;

  if (gameMode === 'computer') {
    playerColor =
      choice.side === 'random'
        ? Math.random() < 0.5
          ? 'w'
          : 'b'
        : choice.side;
    computerColor = playerColor === 'w' ? 'b' : 'w';
  } else {
    playerColor = 'w';
    computerColor = null;
  }

  if (!isStartScreen || game.history().length > 0) {
    game.reset();
    boardView.syncFromBoard(game.board());
  }
  syncAll();
  boardView.setViewInsets(measureViewInsets());

  if (gameMode === 'computer') {
    boardView.setPlayerEdge(playerColor);
    boardView.setFlipped(playerColor === 'b');
    ui.showStartToast(playerColor);
  } else {
    boardView.setPlayerEdge(null);
    boardView.setFlipped(false);
    ui.hideStartToast();
  }
  maybeStartComputerMove();
}

function handleNewGame() {
  return openNewGameDialog({ isStartScreen: false });
}

function handleUndo() {
  if (animating || loading) return;
  ui.cancelPromotion();
  cancelAISearch();
  aiError = null;

  if (gameMode === 'computer') {
    if (!canPlayerUndo()) {
      syncAll();
      return;
    }
    if (game.turn() === playerColor) {
      game.undo();
    }
    while (game.history().length > 0 && game.turn() !== playerColor) {
      game.undo();
    }
  } else {
    const undone = game.undo();
    if (!undone) return;
  }

  clearSelection();
  boardView.syncFromBoard(game.board());
  syncAll();
  announceFights();
}

function handleRetryAI() {
  if (animating || loading || newGameDialogOpen || !isComputerTurn()) return;
  aiError = null;
  maybeStartComputerMove();
}

function handleFlipBoard() {
  if (fightActive) return;
  boardView.setFlipped(!boardView.isFlipped());
}

function handleResetView() {
  boardView.resetView();
}

function handleTogglePieceSymbols() {
  pieceSymbols = !pieceSymbols;
  savePieceSymbols(pieceSymbols);
  boardView.setPieceSymbols(pieceSymbols);
  syncUI();
}

function handleSkipFight() {
  if (!fightActive) return;
  try {
    director.skip();
  } catch (err) {
    console.error('Fight director skip failed:', err);
  }
}

function handleToggleFastMode() {
  fastMode = !fastMode;
  try {
    director.setFastMode(fastMode);
  } catch (err) {
    console.error('Fight director setFastMode failed:', err);
  }
  syncUI();
}

function handleToggleSound() {
  sound.setMuted(!sound.isMuted());
  syncUI();
}

function handleChangeSoundVolume(volume) {
  sound.setSoundVolume(volume);
}

function handleToggleMusic() {
  sound.setMusicEnabled(!sound.isMusicEnabled());
  syncUI();
}

function handleChangeMusicVolume(volume) {
  sound.setMusicVolume(volume);
}

function handleChangeGraphics() {
  graphics = nextGraphics(graphics);
  saveGraphics(graphics);
  boardView.setGraphics(graphics);
  syncUI();
}

window.addEventListener('resize', scheduleInsetSync);
window.addEventListener('orientationchange', scheduleInsetSync);
window.addEventListener('beforeunload', () => {
  if (insetRaf !== null) {
    window.cancelAnimationFrame(insetRaf);
    insetRaf = null;
  }
  if (expectTimer !== null) {
    window.clearTimeout(expectTimer);
    expectTimer = null;
  }
  loadingController.dispose();
  aiClient.dispose();
});

function nextAnimationFrame() {
  return new Promise((resolve) => window.requestAnimationFrame(resolve));
}

function scheduleInitialExpect() {
  if (expectTimer !== null) window.clearTimeout(expectTimer);
  expectTimer = window.setTimeout(() => {
    expectTimer = null;
    if (!loading) announceFights();
  }, 400);
}

async function finalizeStartup(attempt, { noticeText = null } = {}) {
  if (attempt !== loadAttempt) return;
  try {
    performance.mark?.('bc3d:sync-start');
    loadingController.setStage('preparing', 0.86);
    boardView.syncFromBoard(game.board());
    performance.mark?.('bc3d:sync-end');
    loadingController.setStage('preparing', 0.9);

    await nextAnimationFrame();
    if (attempt !== loadAttempt) return;

    performance.mark?.('bc3d:shaders-start');
    await boardView.prepareFirstFrame({
      onShadersReady() {
        performance.mark?.('bc3d:shaders-end');
        loadingController.setStage('preparing', 0.96);
      },
    });
    performance.mark?.('bc3d:first-frame-end');
    if (attempt !== loadAttempt) return;

    performance.measure?.('bc3d:models', 'bc3d:models-start', 'bc3d:models-end');
    performance.measure?.('bc3d:sync', 'bc3d:sync-start', 'bc3d:sync-end');
    performance.measure?.('bc3d:shaders', 'bc3d:shaders-start', 'bc3d:shaders-end');
    performance.measure?.('bc3d:first-frame', 'bc3d:shaders-end', 'bc3d:first-frame-end');
  } catch (err) {
    console.error('Failed to prepare battlefield:', err);
    if (attempt === loadAttempt) {
      loadingController.fail(LOAD_ERROR_MESSAGES.failed, { kind: 'error' });
    }
    return;
  }

  loading = false;
  boardView.forgive();
  boardView.startLoop();
  syncAll();
  performance.mark?.('bc3d:ready');
  loadingController.finish();
  if (noticeText) ui.showLoadError(noticeText);
  else ui.hideLoadError();
  sound.setGameReady();
  scheduleInitialExpect();
  await openNewGameDialog({ isStartScreen: true });
}

async function runLoadAttempt(attempt) {
  performance.mark?.('bc3d:models-start');
  let missing = [];
  let failedLoad = false;
  try {
    ({ missing = [] } = (await director.load({
      onProgress(share) {
        if (attempt !== loadAttempt) return;
        loadingController.setModelProgress(share);
      },
    })) ?? {});
  } catch (err) {
    failedLoad = true;
    console.error('Fight director load failed:', err);
  }
  performance.mark?.('bc3d:models-end');

  if (attempt !== loadAttempt) return;
  if (failedLoad) {
    loadingController.fail(LOAD_ERROR_MESSAGES.failed, { kind: 'error' });
    return;
  }

  const noticeText = missing.length > 0 ? LOAD_ERROR_MESSAGES.partial : null;
  await finalizeStartup(attempt, { noticeText });
}

function yieldForPaint() {
  return new Promise((resolve) => {
    if (document.hidden) {
      window.setTimeout(resolve, 0);
      return;
    }
    window.requestAnimationFrame(() => window.setTimeout(resolve, 0));
  });
}

function handleRetryLoad() {
  if (!loading || !boardView || !director) return;
  loadAttempt += 1;
  ui.hideLoadError();
  loadingController.retry();
  runLoadAttempt(loadAttempt);
}

function handlePlayWithShapes() {
  if (!loading || !boardView || !director) return;
  loadAttempt += 1;
  finalizeStartup(loadAttempt, { noticeText: LOAD_ERROR_MESSAGES.shapes });
}

async function init() {
  loadAttempt += 1;
  const attempt = loadAttempt;
  loadingController.start();

  // Let the inline loading screen paint before synchronous WebGL/scene setup runs.
  await yieldForPaint();

  performance.mark?.('bc3d:scene-init-start');
  boardView = createBoardView({
    canvas,
    onSquareClick: handleSquareClick,
    graphics,
    pieceSymbols,
    deferLoop: true,
  });

  director = createFightDirector({
    scene: boardView.scene,
    camera: boardView.camera,
    renderer: boardView.renderer,
    sound,
  });
  boardView.setDirector(director);
  boardView.setOnFrame((dt) => {
    try {
      director.update(dt);
    } catch (err) {
      console.error('Fight director update error:', err);
    }
  });
  performance.mark?.('bc3d:scene-init-end');
  performance.measure?.('bc3d:scene-init', 'bc3d:scene-init-start', 'bc3d:scene-init-end');

  if (import.meta.env.DEV) window.battle = { game, boardView, director, executeMove, syncAll, selected: () => selectedSquare };

  boardView.setPlayerEdge(gameMode === 'computer' ? playerColor : null);
  boardView.setViewInsets(measureViewInsets());
  syncAll();

  await runLoadAttempt(attempt);
}

init();
