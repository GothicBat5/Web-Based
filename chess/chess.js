(() => {
  // Pieces are Unicode text (\uFE0E forces text, not emoji, rendering) - no image assets.
  const GLYPH = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟" };
  const glyph = (t) => GLYPH[t] + "\uFE0E";
  const BACK = ["R", "N", "B", "Q", "K", "B", "N", "R"];

  const boardEl = document.getElementById("board");
  const statusEl = document.getElementById("status");

  let board, turn, selected, hints, last, history, flipped = false, over;

  const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

  function newGame() {
    board = Array.from({ length: 8 }, () => Array(8).fill(null));
    BACK.forEach((t, c) => {
      board[0][c] = { t, c: "b" };
      board[1][c] = { t: "P", c: "b" };
      board[6][c] = { t: "P", c: "w" };
      board[7][c] = { t, c: "w" };
    });
    turn = "w"; selected = null; hints = []; last = null; history = []; over = false;
    render();
  }

  // Pseudo-legal moves (no check detection, castling or en passant).
  function movesFor(r, c) {
    const p = board[r][c];
    const out = [];
    const add = (nr, nc) => {
      if (!inside(nr, nc)) return false;
      const target = board[nr][nc];
      if (target && target.c === p.c) return false;
      out.push([nr, nc]);
      return !target; // keep sliding only through empty squares
    };
    const slide = (dirs) => dirs.forEach(([dr, dc]) => {
      let nr = r + dr, nc = c + dc;
      while (add(nr, nc)) { nr += dr; nc += dc; }
    });
    const ortho = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const diag = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

    switch (p.t) 
    {
      case "P": {
        const d = p.c === "w" ? -1 : 1;
        const start = p.c === "w" ? 6 : 1;

        if (inside(r + d, c) && !board[r + d][c])
         {
          out.push([r + d, c]);
          if (r === start && !board[r + 2 * d][c]) out.push([r + 2 * d, c]);
        }
        [-1, 1].forEach((dc) => {
          const t = inside(r + d, c + dc) && board[r + d][c + dc];
          if (t && t.c !== p.c) out.push([r + d, c + dc]);
        });
        break;

      }
      case "N":
        [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
          .forEach(([dr, dc]) => add(r + dr, c + dc));
        break;

      case "K": [...ortho, ...diag].forEach(([dr, dc]) => add(r + dr, c + dc)); break;
      case "R": slide(ortho); break;
      case "B": slide(diag); break;
      case "Q": slide([...ortho, ...diag]); break;
    }
    return out;
  }

  function move(from, to) 
  {
    const piece = board[from[0]][from[1]];
    const captured = board[to[0]][to[1]];
    history.push({ from, to, piece: { ...piece }, captured, turn });
    board[to[0]][to[1]] = piece;
    board[from[0]][from[1]] = null;

    if (piece.t === "P" && (to[0] === 0 || to[0] === 7)) piece.t = "Q"; // auto-queen
    if (captured && captured.t === "K") over = piece.c;

    last = [from, to];
    turn = turn === "w" ? "b" : "w";
    selected = null; hints = [];
    render();
  }

  function undo() 
  {
    const h = history.pop();
    if (!h) return;
    board[h.from[0]][h.from[1]] = h.piece;
    board[h.to[0]][h.to[1]] = h.captured;
    turn = h.turn; over = false; selected = null; hints = [];
    const prev = history[history.length - 1];
    last = prev ? [prev.from, prev.to] : null;
    render();
  }

  function select(r, c) 
  {
    selected = [r, c];
    hints = movesFor(r, c);
    render();
  }

  const isHint = (r, c) => hints.some(([hr, hc]) => hr === r && hc === c);
  const name = (c) => (c === "w" ? "White" : "Black");

  function render() 
  {
    boardEl.innerHTML = "";

    for (let i = 0; i < 8; i++)
     {
      for (let j = 0; j < 8; j++)
      {
        const r = flipped ? 7 - i : i;
        const c = flipped ? 7 - j : j;
        const sq = document.createElement("div");
        sq.className = "sq " + ((r + c) % 2 ? "dark" : "light");
        sq.dataset.r = r;
        sq.dataset.c = c;
        if (selected && selected[0] === r && selected[1] === c) sq.classList.add("selected");
        if (last && last.some(([lr, lc]) => lr === r && lc === c)) sq.classList.add("last");
        if (isHint(r, c)) sq.classList.add("hint", ...(board[r][c] ? ["capture"] : []));
        const p = board[r][c];

        if (p) 
        {
          const el = document.createElement("span");
          el.className = "piece " + p.c;
          el.textContent = glyph(p.t);
          sq.appendChild(el);
        }
        boardEl.appendChild(sq);
      }
    }
    statusEl.textContent = over ? `${name(over)} captured the king. ${name(over)} wins.` : `${name(turn)} to move`;
  }

  // --- Input: click-to-move and drag-and-drop share one pointer handler ---
  boardEl.addEventListener("pointerdown", (e) => {
    const sqEl = e.target.closest(".sq");
    if (!sqEl || over) return;
    const r = +sqEl.dataset.r, c = +sqEl.dataset.c;

    if (selected && isHint(r, c)) return move(selected, [r, c]);

    const p = board[r][c];

    if (!p || p.c !== turn) 
    { 
      selected = null; 
      hints = []; 
      return render(); 
    }

    select(r, c);
    startDrag(e, r, c);
  });

  function startDrag(e, r, c) 
  {
    const sqEl = boardEl.querySelector(`[data-r="${r}"][data-c="${c}"]`);
    const pieceEl = sqEl.querySelector(".piece");
    const ghost = document.createElement("div");
    ghost.className = "ghost piece " + board[r][c].c;
    ghost.textContent = glyph(board[r][c].t);
    let dragging = false;
    const place = (ev) => { ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px"; };

    const onMove = (ev) => {
      if (!dragging) {
        dragging = true;
        document.body.appendChild(ghost);
        pieceEl.classList.add("dragging");
      }
      place(ev);
    };
    const onUp = (ev) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      ghost.remove();
      if (!dragging) return; // plain click: keep selection
      const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".sq");
      if (target && isHint(+target.dataset.r, +target.dataset.c)) {
        move([r, c], [+target.dataset.r, +target.dataset.c]);
      } 
      else {
        render();
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    place(e);
  }

  document.getElementById("flip").onclick = () => { flipped = !flipped; render(); };
  document.getElementById("undo").onclick = undo;
  document.getElementById("reset").onclick = newGame;

  newGame();
})();
