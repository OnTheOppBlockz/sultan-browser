const pageSnapshotImpl = (() => {
  let session, card, cardTimer;
  // Wait for cancelled captures to finish restoring scroll before a new one starts.
  const captureTails = new WeakMap();
  const canvas = (width, height) => el('canvas', { width, height });
  // DOM client coordinates and DOMRect use the same CSS units, even when
  // the monitor or page zoom changes. Map to the actual captured pixels once.
  function snapshotPoint(rect, x, y, width, height) {
    if (![rect.left,rect.top,rect.width,rect.height,x,y,width,height].every(Number.isFinite) ||
        rect.width <= 0 || rect.height <= 0 || width <= 0 || height <= 0) return null;
    const clamp = n => Math.max(0, Math.min(1, n));
    return [Math.round(clamp((x-rect.left)/rect.width)*width),
      Math.round(clamp((y-rect.top)/rect.height)*height)];
  }
  function fullGeometry(page, tile) {
    if (![page.width,page.height,page.total,page.y,tile.width,tile.height].every(Number.isFinite) ||
        page.width <= 0 || page.height <= 0 || page.total <= 0 || tile.width <= 0 || tile.height <= 0) throw Error();
    const width = Math.min(tile.width, 2000);
    const scale = width / tile.width * tile.height / page.height;
    const rawHeight = Math.round(scale * Math.min(20000, page.total));
    const height = Math.min(rawHeight, 20000);
    if (!height || width * height > 40000000) throw Error();
    return { width, height, scale, capped: rawHeight > 20000 || page.total > 20000 };
  }
  function sameViewport(a, b, y) {
    // The page may grow meanwhile: many load more while you scroll
    return !!b && a.width === b.width && a.height === b.height && Number.isFinite(b.y) && Math.abs(b.y-y) <= 1;
  }
  function tileSlice(geometry, page, tile, y, covered) {
    const top = Math.round(y * geometry.scale), bottom = Math.round((y + page.height) * geometry.scale);
    if (top > covered || bottom <= top) throw Error();
    const from = Math.max(top, covered), to = Math.min(bottom, geometry.height);
    if (to <= from) return null;
    // A clamped last scroll can overlap the previous tile. Keep already
    // captured rows; crop the source tile to only its uncovered interval.
    const sourceTop = (from-top)*tile.height/(bottom-top);
    const sourceHeight = (to-from)*tile.height/(bottom-top);
    return { sourceTop, sourceHeight, from, height: to-from, end:to };
  }
  function dropCard() {
    card?.remove();
    clearTimeout(cardTimer);
    card = null;
  }
  // The copy is on the clipboard already. For a few seconds this small picture opens it for drawing or saving.
  function offerEdit(image) {
    const small = canvas(180, Math.max(1, Math.min(120, Math.round(image.height / image.width * 180))));
    const ctx = small.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, 180, image.height / image.width * 180);
    card = el('button', { type: 'button', className: 'shot-card' }, small, T('Edit'));
    card.onclick = () => open('', image);
    document.body.append(card);
    const expire = () => { cardTimer = setTimeout(dropCard, 8000); };
    card.onfocus = () => clearTimeout(cardTimer);
    card.onblur = expire;
    expire();
  }
  function cancel() {
    dropCard();
    if (!session) return;
    const { dialog, view, navigate, capturing, stopGeometry } = session;
    session = null;
    stopGeometry?.();
    if (!capturing) view.removeEventListener('did-start-navigation', navigate);
    dialog.close();
    dialog.remove();
  }
  // Starts with the page standing still, ready for a selection. With `picture`, opens that one for drawing.
  function open(start = 'Select region', picture) {
    const view = current()?.view;
    if (session || mode !== 'real' || bossOn || !view) return;
    if (!/^https?:\/\/|^file:.*\/(start|error)\.html/i.test(safeUrl(view))) return toast(T('Snapshot failed'));
    dropCard();
    commandPalette.close(); closePanel(); closeQuick(); closeModal(); closeGxMenu(); closeTabSearch();
    const dialog = el('dialog', { className: 'snapshot' });
    dialog.setAttribute('aria-label', T('Page snapshot'));
    const actions = el('div', { className: 'shot-actions' });
    const status = el('strong', { textContent: T('Page snapshot') });
    status.setAttribute('role', 'status');
    const stage = el('div', { className: 'shot-stage' });
    const navigate = e => {
      if (!e.isMainFrame) return;
      state.navigated = true;
      if (session === state) cancel();
    };
    view.addEventListener('did-start-navigation', navigate);
    dialog.oncancel = event => { event.preventDefault(); cancel(); };
    const state = session = { dialog, view, navigate, capturing: false, navigated: false };
    const checkGeometry = () => {
      if (session !== state || !state.frame) return;
      const now = view.getBoundingClientRect(), old = state.frame;
      if (['left','top','width','height'].some(k => Math.abs(now[k]-old[k]) > .5)) cancel();
    };
    const observer = new ResizeObserver(checkGeometry);
    observer.observe(view);
    window.addEventListener('resize', checkGeometry);
    state.stopGeometry = () => { observer.disconnect(); window.removeEventListener('resize', checkGeometry); };
    const valid = () => state === session && current()?.view === view && !bossOn && mode === 'real';
    function action(label, fn) {
      const b = el('button', { type: 'button', className: 'btn ghost', textContent: T(label) });
      b.onclick = async () => {
        if (!valid()) return;
        try { await fn(); } catch { if (valid()) status.textContent = T('Snapshot failed'); }
      };
      actions.append(b);
      return b;
    }
    const close = action('Close', cancel);
    const bar = el('div', { className: 'shot-bar' }, status, actions, close);
    dialog.append(stage, bar);
    document.body.append(dialog);
    const id = view.getWebContentsId();
    const call = async (op, data) => {
      if (!valid()) throw Error();
      const result = await window.sultan.snapshot(id, op, data);
      if (!valid() || result == null) throw Error();
      return result;
    };
    const png = surface => new Promise(resolve => surface.toBlob(resolve, 'image/png'));
    async function copy(surface) {
      const blob = await png(surface);
      if (!valid()) return false;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return valid();
    }
    // Like the Snipping Tool: what you picked is copied at once. If Windows refuses, the picture stays open instead.
    async function deliver(image, note) {
      dialog.className = 'snapshot sending';
      // Avoid allocating a second full-page canvas and focusing invisible
      // editor actions while the automatic copy is still pending.
      stage.replaceChildren();
      close.focus();
      try {
        if (!(await copy(image))) return;
      } catch {
        if (!valid()) return;
        place(false);
        status.textContent = T('Copy failed');
        return edit(image, false);
      }
      cancel();
      toast(note || 'Copied');
      offerEdit(image);
    }
    const captureChoices = [];
    const captures = {};
    let choosing = true;
    for (const label of ['Visible area', 'Select region', 'Full page']) {
      const button = action(label, captures[label] = async () => {
        if (!choosing) return;
        choosing = false;
        place(label === 'Select region');
        stage.replaceChildren();
        actions.replaceChildren();
        status.textContent = T(label) + '…';
        close.focus();
        const previous = captureTails.get(view) ?? Promise.resolve();
        let release;
        const tail = new Promise(resolve => { release = resolve; });
        captureTails.set(view, tail);
        state.capturing = true;
        try {
          await previous;
          if (!valid()) return;
          const full = label === 'Full page';
          const page = full && await call('measure');
          if (full && (!(page?.width > 0) || !(page.height > 0) || !(page.total > 0) || !Number.isFinite(page.y))) throw Error();
          let image, geometry, covered = 0, capped = false;
          try {
            let y = 0;
            do {
              if (full) {
                if (Math.abs(await call('scroll', y) - y) > 1) throw Error();
                await new Promise(resolve => setTimeout(resolve, 90));
                if (!sameViewport(page, await call('measure'), y)) throw Error();
              }
              const tile = new Image();
              tile.src = await call('tile');
              await tile.decode();
              if (!valid() || !tile.width || !tile.height) throw Error();
              if (!image) {
                if (full) {
                  geometry = fullGeometry(page, tile);
                  image = canvas(geometry.width, geometry.height);
                  capped = geometry.capped;
                } else image = canvas(tile.width, tile.height);
              }
              if (!full) {
                image.getContext('2d').drawImage(tile, 0, 0);
                break;
              }
              if (!sameViewport(page, await call('measure'), y)) throw Error();
              const piece = tileSlice(geometry, page, tile, y, covered);
              if (!piece) throw Error();
              image.getContext('2d').drawImage(tile, 0,piece.sourceTop,tile.width,piece.sourceHeight,
                0,piece.from,image.width,piece.height);
              covered = piece.end;
              if (covered >= image.height) break;
              const next = Math.min(y + page.height, page.total - page.height);
              if (next <= y) break;
              y = next;
            } while (valid());
            if (full && valid() && covered !== image?.height) throw Error();
          } finally {
            if (full && !state.navigated && view.isConnected && safeUrl(view) === state.url) {
              await window.sultan.snapshot(id, 'scroll', page.y);
            }
          }
          if (!valid()) return;
          if (label === 'Select region') { status.textContent = T(label); edit(image, true); }
          else await deliver(image, capped && T('Height limit reached') + ' · ' + image.height + ' px');
        } catch {
          if (valid()) {
            place(false);
            stage.replaceChildren();
            actions.replaceChildren(...captureChoices);
            status.textContent = T('Snapshot failed');
            choosing = true;
            button.focus();
          }
        } finally {
          state.capturing = false;
          if (session !== state) view.removeEventListener('did-start-navigation', navigate);
          release();
          if (captureTails.get(view) === tail) captureTails.delete(view);
        }
      });
      captureChoices.push(button);
    }
    // Selecting happens right on top of the page, everything else in a normal dialog
    function place(onPage) {
      const box = onPage && view.getBoundingClientRect();
      state.frame = box || null;
      dialog.className = onPage ? 'snapshot snip' : 'snapshot';
      status.hidden = onPage; // the buttons say it
      dialog.style = onPage ? `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px` : '';
      bar.setAttribute('style', onPage ? 'flex-wrap:wrap;justify-content:center;max-height:calc(100% - 24px);overflow:auto' : '');
    }
    actions.replaceChildren();
    state.url = safeUrl(view);
    place(!picture && start === 'Select region');
    dialog.showModal();
    if (picture) return edit(picture, false);
    return captures[start]();

    function edit(base, crop) {
      const surface = canvas(base.width, base.height);
      const ctx = surface.getContext('2d');
      stage.replaceChildren(surface);
      surface.setAttribute('aria-label', T(crop ? 'Select region' : 'Page snapshot'));
      let tool = crop ? 'Box' : 'Pen', stroke, region, regionCommitted = false;
      // Until you begin: what to do, in the middle of the page
      const hint = el('div', { className: 'shot-hint', textContent: T('Drag over the part you want') });
      if (crop) stage.append(hint);
      const marks = [];
      const colour = getComputedStyle(document.body).getPropertyValue('--accent').trim();
      function paint() {
        // Replace transparent pixels too, so undo cannot leave ink behind.
        ctx.clearRect(0, 0, surface.width, surface.height);
        ctx.drawImage(base, 0, 0);
        if (crop) {
          const picked = stroke ? [...stroke.points[0], ...stroke.points.at(-1)] : region;
          ctx.fillStyle = 'rgba(8, 8, 18, .5)';
          ctx.fillRect(0, 0, surface.width, surface.height);
          const around = stroke?.type === 'Free' && outline(stroke.points);
          if (around) { ctx.save(); ctx.clip(around); ctx.drawImage(base, 0, 0); ctx.restore(); }
          else if (picked) {
            const [x, y] = [Math.min(picked[0], picked[2]), Math.min(picked[1], picked[3])];
            const [w, h] = [Math.abs(picked[2] - picked[0]), Math.abs(picked[3] - picked[1])];
            if (w && h) ctx.drawImage(base, x, y, w, h, x, y, w, h);
          }
        }
        ctx.strokeStyle = colour;
        ctx.lineWidth = Math.max(3, surface.width / 450);
        ctx.lineCap = ctx.lineJoin = 'round';
        if (crop && !stroke && region) {
          const [x,y,a,b] = region;
          ctx.strokeRect(Math.min(x,a), Math.min(y,b), Math.abs(a-x), Math.abs(b-y));
        }
        for (const { points, type } of marks) {
          const [x,y] = points[0], [a,b] = points.at(-1);
          if (crop && type === 'Free') { ctx.stroke(outline(points)); continue; }
          if (crop) { ctx.strokeRect(x, y, a-x, b-y); size(x, y, a, b); continue; }
          ctx.beginPath();
          ctx.moveTo(x,y);
          if (type === 'Pen') for (const p of points) ctx.lineTo(...p);
          else {
            ctx.lineTo(a,b);
            const angle = Math.atan2(b-y,a-x);
            for (const t of [angle-.5, angle+.5]) {
              ctx.moveTo(a,b);
              ctx.lineTo(a-5*ctx.lineWidth*Math.cos(t), b-5*ctx.lineWidth*Math.sin(t));
            }
          }
          ctx.stroke();
        }
      }
      function outline(points) {
        const path = new Path2D();
        points.forEach((p, i) => (i ? path.lineTo(...p) : path.moveTo(...p)));
        path.closePath();
        return path;
      }
      // How big the picture will be, beside the selection
      function size(x, y, a, b) {
        const text = Math.abs(a-x) + ' \u00d7 ' + Math.abs(b-y), k = surface.width / (surface.clientWidth || surface.width);
        ctx.font = `600 ${13*k}px sans-serif`;
        const w = ctx.measureText(text).width + 14*k, h = 22*k, left = Math.min(Math.min(x,a), surface.width - w);
        const top = Math.min(y,b) > h + 6*k ? Math.min(y,b) - h - 6*k : Math.min(y,b) + 6*k;
        ctx.fillStyle = 'rgba(8, 8, 18, .85)'; ctx.fillRect(left, top, w, h);
        ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, left + 7*k, top + h/2);
      }
      paint();
      function point(e) {
        return snapshotPoint(surface.getBoundingClientRect(), e.clientX,e.clientY,base.width,base.height);
      }
      surface.onpointerdown = e => {
        if (!valid() || regionCommitted || stroke || !e.isPrimary || e.button !== 0) return;
        const start = point(e); if (!start) return;
        surface.setPointerCapture(e.pointerId);
        hint.remove();
        stroke = { pointerId: e.pointerId, type: tool, points: [start] };
        marks.push(stroke);
      };
      surface.onpointermove = e => {
        if (!stroke || e.pointerId !== stroke.pointerId) return;
        const next = point(e); if (!next) return;
        if (stroke.type === 'Box' || stroke.type === 'Arrow') stroke.points[1] = next;
        else stroke.points.push(next);
        paint();
      };
      function discardStroke(e) {
        if (!stroke || (e && e.pointerId !== stroke.pointerId)) return;
        marks.pop();
        stroke = null;
        paint();
      }
      surface.onpointercancel = discardStroke;
      surface.onlostpointercapture = discardStroke;
      surface.onpointerup = e => {
        if (!stroke || e.pointerId !== stroke.pointerId) return;
        if (!point(e)) { discardStroke(e); return; }
        surface.onpointermove(e);
        const points = stroke.type === 'Free' && stroke.points, of = (i, pick) => pick(...points.map((p) => p[i]));
        const [x,y] = points ? [of(0, Math.min), of(1, Math.min)] : stroke.points[0], [a,b] = points ? [of(0, Math.max), of(1, Math.max)] : stroke.points.at(-1);
        stroke = null;
        if (!crop) {
          undo.disabled = false;
          return;
        }
        if (a === x || b === y) { marks.pop(); paint(); return; }
        return commitRegion(x,y,a,b, points && outline(points));
      };
      function commitRegion(x,y,a,b, shape) {
        if (!valid() || regionCommitted || stroke || a === x || b === y) return;
        regionCommitted = true;
        const part = canvas(Math.abs(a-x), Math.abs(b-y));
        const to = part.getContext('2d');
        if (shape) { to.translate(-Math.min(x,a), -Math.min(y,b)); to.clip(shape); to.resetTransform(); } // around it the picture stays see-through
        to.drawImage(base, -Math.min(x,a), -Math.min(y,b));
        actions.replaceChildren();
        return deliver(part);
      }
      if (crop) {
        const shapes = [['Select region', 'Box'], ['Free shape', 'Free']].map(([label, type]) => action(label, () => { tool = type; mark(); surface.focus(); }));
        const mark = () => shapes.forEach((b, i) => b.setAttribute('aria-pressed', String((tool === 'Free') === (i === 1))));
        mark();
        action('Visible area', () => commitRegion(0, 0, base.width, base.height));
        action('Full page', () => { if (!regionCommitted && !stroke) { choosing = true; return captures['Full page'](); } });
        // Without a mouse: the arrow keys move a selection, with Shift they resize it, with Ctrl in single pixels. Enter copies it.
        surface.tabIndex = 0;
        surface.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Enter');
        surface.setAttribute('style', 'outline-offset:-2px');
        surface.onblur = () => { surface.style.outline = ''; };
        surface.onfocus = () => { surface.style.outline = '2px solid var(--accent)'; };
        surface.onkeydown = e => {
          if (stroke || e.altKey) return;
          if (e.key === 'Enter') { e.preventDefault(); return commitRegion(...region ?? [0, 0, base.width, base.height]); }
          const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
          if (!way) return;
          e.preventDefault();
          hint.remove();
          if (!region) region = [base.width, base.height, base.width, base.height].map((n, i) =>
            i < 2 ? Math.floor(n / 4) : Math.max(1, Math.floor(3 * n / 4)));
          else {
            const [x, y, a, b] = region, [dx, dy] = way.map(n => n * (e.ctrlKey ? 1 : 10));
            const within = (n, low, high) => Math.max(low, Math.min(high, n));
            if (e.shiftKey) region = [x, y, within(a + dx, x + 1, base.width), within(b + dy, y + 1, base.height)];
            else { const left = within(x + dx, 0, base.width - a + x), top = within(y + dy, 0, base.height - b + y); region = [left, top, left + a - x, top + b - y]; }
          }
          paint();
        };
        surface.focus();
        return;
      }
      const tools = ['Pen','Arrow'].map(name => action(name, () => { tool = name; highlight(); }));
      function highlight() { tools.forEach((b,i) => b.setAttribute('aria-pressed', String(i === (tool === 'Pen' ? 0 : 1)))); }
      highlight();
      const undo = action('Undo', () => {
        if (stroke || !marks.length) return;
        marks.pop();
        paint();
        if (!marks.length) {
          if (document.activeElement === undo) tools[tool === 'Pen' ? 0 : 1].focus();
          undo.disabled = true;
        }
      });
      undo.disabled = true;
      // A pending encode/clipboard/native Save must not accept another export.
      const exportButtons = [];
      let exporting = false;
      function exportAction(label, fn) {
        const button = action(label, async () => {
          if (exporting) return;
          exporting = true;
          const restoreFocus = document.activeElement === button;
          if (restoreFocus) close.focus();
          exportButtons.forEach(b => { b.disabled = true; });
          try {
            await fn();
          } finally {
            exporting = false;
            exportButtons.forEach(b => { b.disabled = false; });
            if (restoreFocus && valid() && document.activeElement === close) button.focus();
          }
        });
        exportButtons.push(button);
        return button;
      }
      exportAction('Copy', async () => {
        if (await copy(surface)) status.textContent = T('Copied');
      });
      exportAction('Save', async () => {
        const bytes = new Uint8Array(await (await png(surface)).arrayBuffer());
        if (await call('save', bytes)) cancel();
      });
      tools[0].focus();
    }
  }
  return { open, cancel };
})();
