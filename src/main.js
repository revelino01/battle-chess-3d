import { createGame } from './core/game.js';
import { createBoardView } from './core/boardView.js';
import { createUI } from './core/ui.js';
import { createFightDirector } from './fights/index.js';

const canvas = document.getElementById('board-canvas');
const game = createGame();

let selectedSquare = null;
let selectedMoves = [];
let animating = false;
let fightActive = false;
let fastMode = false;
let loading = true;

const boardView = createBoardView({
  canvas,
  onSquareClick: handleSquareClick,
});

const director = createFightDirector({
  scene: boardView.scene,
  camera: boardView.camera,
  renderer: boardView.renderer,
});
boardView.setDirector(director);
boardView.setOnFrame((dt) => {
  try {
    director.update(dt);
  } catch (err) {
    console.error('Fight director update error:', err);
  }
});

const ui = createUI({
  onNewGame: handleNewGame,
  onUndo: handleUndo,
  onFlipBoard: handleFlipBoard,
  onSkipFight: handleSkipFight,
  onToggleFastMode: handleToggleFastMode,
});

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
  ui.updateStatus(game.status());
  ui.updateMoveList(history);
  ui.updateControls({
    animating,
    fightActive,
    canUndo: history.length > 0,
    fastMode,
    loading,
  });
}

function syncAll() {
  refreshHighlights();
  syncUI();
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
      boardView.finalizeCapture(move, victimObj, cameraSnap, { failed });
    }
  } else {
    try {
      await boardView.animateNonCaptureMove(move, { fastMode });
    } catch (err) {
      console.error('Move animation failed:', err);
      boardView.syncFromBoard(game.board());
    }
  }

  animating = false;
  boardView.setInputLocked(false);
  syncAll();
}

async function handleSquareClick(clicked, groundSquare) {
  if (animating || loading) return;
  if (game.status().isGameOver) return;

  // The selected piece can hide a legal square behind it; favour the move there.
  const hidesLegalMove =
    clicked === selectedSquare && selectedMoves.some((m) => m.to === groundSquare);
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
        if (!chosen || animating || loading) return;
        await executeMove({ from, to: square, promotion: chosen });
      } else {
        await executeMove({ from: selectedSquare, to: square });
      }
      return;
    }
  }

  const piece = game.get(square);
  if (piece && piece.color === game.turn()) {
    selectedSquare = square;
    selectedMoves = game.legalMoves(square);
    refreshHighlights();
  } else if (selectedSquare) {
    clearSelection();
    refreshHighlights();
  }
}

function handleNewGame() {
  if (animating || loading) return;
  ui.cancelPromotion();
  clearSelection();
  game.reset();
  boardView.syncFromBoard(game.board());
  syncAll();
}

function handleUndo() {
  if (animating || loading) return;
  ui.cancelPromotion();
  const undone = game.undo();
  if (!undone) return;
  clearSelection();
  boardView.syncFromBoard(game.board());
  syncAll();
}

function handleFlipBoard() {
  if (fightActive) return;
  boardView.setFlipped(!boardView.isFlipped());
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

async function init() {
  syncAll();
  const loadingTimer = window.setTimeout(() => {
    if (loading) ui.setLoading(true);
  }, 180);

  try {
    await director.load();
  } catch (err) {
    console.error('Fight director load failed; using fallback pieces:', err);
  } finally {
    window.clearTimeout(loadingTimer);
    ui.setLoading(false);
  }

  loading = false;
  boardView.syncFromBoard(game.board());
  syncAll();
}

init();
