
'use strict';

window.MapView = (() => {
  const WIDTH = 1419, HEIGHT = 2048;
  const paths = { default: 'assets/gta_5_map.webp' };

  let map, overlay, style = 'default', clickHandler = null;
  const markers = new Map();
  const bounds = [[0, 0], [HEIGHT, WIDTH]];

  function init(onClick) {
    clickHandler = onClick;

    map = L.map('map', {
      crs: L.CRS.Simple,
      minZoom: -3,
      maxZoom: 3,
      zoomSnap: .25,
      zoomDelta: .5,
      attributionControl: false,
      zoomControl: true
    });

    overlay = L.imageOverlay(paths[style], bounds, {
      interactive: false
    }).addTo(map);

    map.fitBounds(bounds);
    map.setMaxBounds([
      [-HEIGHT * .35, -WIDTH * .35],
      [HEIGHT * 1.35, WIDTH * 1.35]
    ]);

    map.on('click', e => clickHandler?.(e.latlng));
  }

  function setStyle(next) {
    if (!paths[next]) return;
    style = next;
    if (overlay) overlay.setUrl(paths[style]);
  }

  function popupContent(p, editable, onEdit, completeCfg, onMove) {
    const wrap = document.createElement('div');

    const name = document.createElement('div');
    name.className = 'popup-name';
    name.textContent = p.name;
    wrap.append(name);

    if (p.description) {
      const desc = document.createElement('div');
      desc.className = 'popup-desc';
      desc.textContent = p.description;
      wrap.append(desc);
    }

    if (completeCfg?.enabled) {
      const label = document.createElement('label');
      label.className = 'popup-check-row';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'point-check popup-check';
      checkbox.checked = Boolean(completeCfg.checked);

      const text = document.createElement('span');
      text.textContent = checkbox.checked ? 'Found / Collected' : 'Mark as found';

      checkbox.addEventListener('change', e => {
        e.stopPropagation();
        const isChecked = e.target.checked;
        text.textContent = isChecked ? 'Found / Collected' : 'Mark as found';
        completeCfg.onToggle(p.id, isChecked);
      });

      label.append(checkbox, text);
      wrap.append(label);
    }

    if (editable) {
      const actions = document.createElement('div');
      actions.className = 'popup-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'popup-edit';
      editBtn.textContent = 'Edit';

      editBtn.addEventListener('click', e => {
        e.stopPropagation();
        map.closePopup();
        onEdit?.(p.id);
      });

      const moveBtn = document.createElement('button');
      moveBtn.type = 'button';
      moveBtn.className = 'popup-move';
      moveBtn.textContent = 'Move';

      moveBtn.addEventListener('click', e => {
        e.stopPropagation();
        map.closePopup();
        onMove?.(p.id);
      });

      actions.append(editBtn, moveBtn);
      wrap.append(actions);
    }

    return wrap;
  }

  function checkpointIcon(color, done) {
    return L.divIcon({
      className: '',
      html: `<div class="checkpoint-pin ${done ? 'checkpoint-done' : ''}" style="background:${color};color:${color}"></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });
  }

  function render(points, onSelect, completed = new Set()) {
    if (!map) return;

    const activeIds = new Set(points.map(p => p.id));

    // Remove only checkpoints that no longer exist.
    for (const [id, marker] of markers) {
      if (!activeIds.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    }

    for (const p of points) {
      const position = [p.y * HEIGHT, p.x * WIDTH];
      const done = completed.has(p.id);
      const marker = markers.get(p.id);

      if (marker) {
        // Reuse existing markers instead of recreating them.
        const old = marker._checkpointData;

        if (old.x !== p.x || old.y !== p.y) {
          marker.setLatLng(position);
        }

        if (old.color !== p.color || old.done !== done) {
          marker.setIcon(checkpointIcon(p.color, done));
        }

        marker._checkpointData = {
          x: p.x,
          y: p.y,
          color: p.color,
          done
        };

        marker._checkpointSelect = onSelect;
      } else {
        // Create a marker only for a new checkpoint.
        const created = L.marker(position, {
          icon: checkpointIcon(p.color, done),
          bubblingMouseEvents: false
        }).addTo(map);

        created.bindPopup(document.createElement('div'));

        created._checkpointData = {
          x: p.x,
          y: p.y,
          color: p.color,
          done
        };

        created._checkpointSelect = onSelect;

        created.on('click', e => {
          if (e.originalEvent) {
            L.DomEvent.stopPropagation(e.originalEvent);
          }

          created._checkpointSelect(p.id);
        });

        markers.set(p.id, created);
      }
    }
  }

  const pulseTimers = new Map();

  function pulse(id) {
    const marker = markers.get(id);
    if (!marker) return;

    const el = marker.getElement();
    const pin = el?.querySelector('.checkpoint-pin');
    if (!pin) return;

    pin.classList.remove('checkpoint-pulse');
    // Force reflow so re-clicking the same checkpoint restarts the pulse cleanly.
    void pin.offsetWidth;
    pin.classList.add('checkpoint-pulse');

    if (pulseTimers.has(id)) {
      clearTimeout(pulseTimers.get(id));
    }

    const timer = setTimeout(() => {
      pin.classList.remove('checkpoint-pulse');
      pulseTimers.delete(id);
    }, 2900);

    pulseTimers.set(id, timer);
  }

  function focus(p, onDone) {
    const marker = markers.get(p.id);
    if (!marker) return;

    map.stop();

    const targetZoom = Math.max(map.getZoom(), 0.75);
    const latlng = marker.getLatLng();

    const sidebarEl = document.getElementById('sidebar');
    const sidebarOpen =
      sidebarEl &&
      !sidebarEl.classList.contains('collapsed') &&
      window.innerWidth > 580;

    let viewCenter = latlng;

    if (sidebarOpen) {
      const point = map.project(latlng, targetZoom);
      const offsetX = Math.min(sidebarEl.offsetWidth * 0.45, 150);
      viewCenter = map.unproject(
        point.subtract([offsetX, 0]),
        targetZoom
      );
    }

    map.setView(viewCenter, targetZoom, {
      animate: true,
      easeLinearity: 0.25
    });

    pulse(p.id);
    onDone?.();
  }

  let activeMovingId = null;

  function setMoving(id) {
    activeMovingId = id ?? null;

    for (const [markerId, marker] of markers) {
      const pin = marker.getElement()?.querySelector('.checkpoint-pin');
      if (pin) {
        pin.classList.toggle('checkpoint-moving', markerId === activeMovingId);
      }
    }
  }

  function showPopup(p, editable, onEdit, completeCfg, options = {}, onMove = null) {
    const marker = markers.get(p.id);
    if (!marker) return;

    const popup = marker.getPopup();
    popup.options.autoPan = options.autoPan ?? true;
    popup.setContent(
      popupContent(p, editable, onEdit, completeCfg, onMove)
    );

    marker.openPopup();
  }

  function fit() {
    map?.fitBounds(bounds);
  }

  function refresh() {
    setTimeout(() => map?.invalidateSize(), 230);
  }

  function normalize(latlng) {
    return {
      x: latlng.lng / WIDTH,
      y: latlng.lat / HEIGHT
    };
  }

  function inBounds(p) {
    return p.x >= 0 && p.x <= 1 &&
      p.y >= 0 && p.y <= 1;
  }

  return {
    init,
    setStyle,
    render,
    focus,
    pulse,
    setMoving,
    showPopup,
    fit,
    refresh,
    normalize,
    inBounds,
    getStyle: () => style
  };
})();
