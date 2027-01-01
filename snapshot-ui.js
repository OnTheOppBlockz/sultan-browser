const pageSnapshotImpl = (() => {
  let session, card, cardTimer;
  // Wait for cancelled captures to finish restoring scroll before a new one starts.
  const captureTails = new WeakMap();
  const canvas = (width, height) => el('canvas', { width, height });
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
    const { dialog, view, navigate, capturing } = session;
    session = null;
    if (!capturing) view.removeEventListener('did-start-navigation', navigate);
    dialog.close();
    dialog.remove();
  }
  // Starts with the page standing still, ready for a selection. With `picture`, opens that one for drawing.
  function open(start = 'Select region', picture) {
    const view = current()?.view;
    if (session || mode !== 'real' || bossOn || !view) return;
    if (!/^https?:\/\//i.test(safeUrl(view))) return toast(T('Snapshot failed'));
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
          if (full && (!(page.height > 0) || !(page.total > 0))) throw Error();
          let image, capped = false;
          try {
            let y = 0;
            do {
              if (full) {
                if (Math.abs(await call('scroll', y) - y) > 1) throw Error();
                await new Promise(resolve => setTimeout(resolve, 90));
              }
              const tile = new Image();
              tile.src = await call('tile');
              await tile.decode();
              if (!valid() || !tile.width || !tile.height) throw Error();
              if (!image) {
                const width = full ? Math.min(tile.width, 2000) : tile.width;
                const h = full ? Math.round(width / tile.width * tile.height * Math.min(20000, page.total) / page.height) : tile.height;
                if (!h || width * Math.min(h, 20000) > 40000000) throw Error();
                capped = h > 20000 || page.total > 20000;
                image = canvas(width, Math.min(h, 20000));
              }
              const height = image.width * tile.height / tile.width;
              const top = full ? Math.round(y * height / page.height) : 0;
              // Adjacent scaled tiles must round their shared edge identically.
              const bottom = full ? Math.round((y + page.height) * height / page.height) : image.height;
              image.getContext('2d').drawImage(tile, 0, top, image.width, bottom - top);
              if (!full || bottom >= image.height) break;
              const next = Math.min(y + page.height, page.total - page.height);
              if (next <= y) break;
              y = next;
            } while (valid());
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
      dialog.className = onPage ? 'snapshot snip' : 'snapshot';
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
      let tool = 'Pen', stroke, region, regionCommitted = false;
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
          if (picked) {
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
          if (crop) { ctx.strokeRect(x, y, a-x, b-y); continue; }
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
      paint();
      function point(e) {
        const r = surface.getBoundingClientRect();
        const unit = n => Math.max(0, Math.min(1, n));
        return [Math.round(unit((e.clientX-r.left)/r.width)*base.width),
          Math.round(unit((e.clientY-r.top)/r.height)*base.height)];
      }
      surface.onpointerdown = e => {
        if (!valid() || regionCommitted || stroke || !e.isPrimary || e.button !== 0) return;
        surface.setPointerCapture(e.pointerId);
        stroke = { pointerId: e.pointerId, type: tool, points: [point(e)] };
        marks.push(stroke);
      };
      surface.onpointermove = e => {
        if (!stroke || e.pointerId !== stroke.pointerId) return;
        if (crop || stroke.type === 'Arrow') stroke.points[1] = point(e);
        else stroke.points.push(point(e));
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
        surface.onpointermove(e);
        const [x,y] = stroke.points[0], [a,b] = stroke.points.at(-1);
        stroke = null;
        if (!crop) {
          undo.disabled = false;
          return;
        }
        if (a === x || b === y) { marks.pop(); paint(); return; }
        return commitRegion(x,y,a,b);
      };
      function commitRegion(x,y,a,b) {
        if (!valid() || regionCommitted || stroke || a === x || b === y) return;
        regionCommitted = true;
        const part = canvas(Math.abs(a-x), Math.abs(b-y));
        part.getContext('2d').drawImage(base, -Math.min(x,a), -Math.min(y,b));
        actions.replaceChildren();
        return deliver(part);
      }
      if (crop) {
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
