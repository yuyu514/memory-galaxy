import { photos } from './photos.js';
import { createSphere } from './sphere.js';
import { extractDominantColors } from './colors.js';
import * as led from './led.js';
import { hydratePhotos, deleteUserPhoto } from './store.js';

await hydratePhotos();

const body = document.body;
const detailView = document.querySelector('#detail-view');
const galleryView = document.querySelector('#gallery-view');
const carousel = document.querySelector('#carousel');
const metaPanel = document.querySelector('#meta-panel');
const projectTitle = document.querySelector('#project-title');
const projectSubtitle = document.querySelector('#project-subtitle');
const projectColors = document.querySelector('#project-colors');
const projectMoods = document.querySelector('#project-moods');
const projectFragments = document.querySelector('#project-fragments');
const currentNumber = document.querySelector('#current-number');
const infoDialog = document.querySelector('#info-dialog');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let currentIndex = 0;
let detailOpen = false;
let lastSwipe = 0;

const FRAG_LABELS = {
  place: 'PLACE',
  song: 'SONG',
  soundSmell: 'SOUND',
  movie: 'MOVIE',
  someone: 'WITH',
  sentence: 'WORDS',
};

const slides = photos.map((photo, index) => {
  const slide = document.createElement('button');
  slide.type = 'button';
  slide.className = 'slide';
  slide.dataset.index = index;
  slide.setAttribute('aria-label', `View ${photo.title.toLowerCase()}`);
  slide.innerHTML = `<img src="${photo.src}" alt="${photo.title.toLowerCase()}" draggable="false" />`;

  const img = slide.querySelector('img');
  const applyRatio = () => {
    if (img.naturalWidth && img.naturalHeight) {
      slide.style.setProperty('--ratio', String(img.naturalWidth / img.naturalHeight));
      if (Number(slide.dataset.index) === currentIndex) {
        requestAnimationFrame(updatePanelMetrics);
      }
    }
  };
  if (img.complete) applyRatio();
  else img.addEventListener('load', applyRatio, { once: true });

  slide.addEventListener('click', (event) => {
    event.stopPropagation();
    if (Date.now() - lastSwipe < 300) return;
    if (index !== currentIndex) {
      setCurrent(index);
      return;
    }
    togglePanel();
  });

  carousel.appendChild(slide);
  return slide;
});

function updatePanelMetrics() {
  const activeEl = slides[currentIndex];
  if (!activeEl) return;
  const w = activeEl.offsetWidth;
  if (w) carousel.style.setProperty('--slide-step', `${w * 0.62}px`);
}

function renderMeta(photo) {
  projectTitle.textContent = photo.title;
  projectSubtitle.textContent = photo.subtitle;

  renderColors(photo);

  const mood = photo.mood || [];
  projectMoods.innerHTML = '';
  mood.forEach((m) => {
    const chip = document.createElement('span');
    chip.className = 'mood-chip';
    chip.textContent = m;
    projectMoods.appendChild(chip);
  });
  projectMoods.classList.toggle('is-empty', mood.length === 0);

  const frags = photo.fragments || {};
  projectFragments.innerHTML = '';
  let count = 0;
  Object.entries(FRAG_LABELS).forEach(([key, label]) => {
    const val = (frags[key] || '').trim();
    if (!val) return;
    const li = document.createElement('li');
    li.setAttribute('aria-label', `${label}: ${val}`);
    const k = document.createElement('span');
    k.className = 'frag-key';
    k.textContent = label;
    const v = document.createElement('span');
    v.className = 'frag-val';
    v.textContent = val;
    li.append(k, v);
    projectFragments.appendChild(li);
    count += 1;
  });
  projectFragments.classList.toggle('is-empty', count === 0);
}

function togglePanel(force) {
  if (!detailOpen) return;
  const open = typeof force === 'boolean' ? force : !detailView.classList.contains('is-open');
  detailView.classList.toggle('is-open', open);
  metaPanel.setAttribute('aria-hidden', String(!open));
}

function renderCarousel(immediate = false) {
  if (immediate) carousel.classList.add('no-motion');
  const total = photos.length;

  slides.forEach((slide, index) => {
    let offset = index - currentIndex;
    if (offset > total / 2) offset -= total;
    if (offset < -total / 2) offset += total;
    const distance = Math.abs(offset);
    const visible = distance <= 1;
    slide.style.setProperty('--offset', offset);
    slide.style.zIndex = 10 - distance;
    slide.classList.toggle('is-active', offset === 0);
    slide.classList.toggle('is-side', distance === 1);
    slide.classList.toggle('is-hidden', !visible);
    slide.tabIndex = visible ? 0 : -1;
    slide.setAttribute('aria-hidden', String(!visible));
  });

  const photo = photos[currentIndex];
  renderMeta(photo);
  updateDeleteButton(photo);

  currentNumber.textContent = String(currentIndex + 1).padStart(2, '0');

  const detailBg = document.querySelector('#detail-bg');
  if (detailBg) detailBg.style.backgroundImage = `url(${photo.src})`;

  requestAnimationFrame(updatePanelMetrics);

  if (!immediate && !reduceMotion && metaPanel) {
    metaPanel.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 400, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
  }
  if (immediate) requestAnimationFrame(() => carousel.classList.remove('no-motion'));
}

function setCurrent(index) {
  currentIndex = (index + photos.length) % photos.length;
  renderCarousel();
  history.replaceState({ photo: photos[currentIndex].id }, '', `#${photos[currentIndex].id}`);
}

function openDetail(index, { push = true, immediate = false } = {}) {
  currentIndex = index;
  detailView.classList.remove('is-open');
  metaPanel.setAttribute('aria-hidden', 'true');
  renderCarousel(immediate);
  detailOpen = true;
  body.classList.add('is-detail');
  galleryView.setAttribute('aria-hidden', 'true');
  detailView.setAttribute('aria-hidden', 'false');
  document.querySelector('.main-nav [data-home]')?.classList.remove('is-active');
  document.querySelector('#works-link')?.classList.add('is-active');
  detailView.classList.remove('is-entering');
  if (!immediate) {
    void detailView.offsetWidth;
    detailView.classList.add('is-entering');
  }
  sphere.setActive(false);
  if (push) history.pushState({ photo: photos[index].id }, '', `#${photos[index].id}`);
}

function closeDetail({ push = true } = {}) {
  if (!detailOpen) return;
  detailOpen = false;
  body.classList.remove('is-detail');
  detailView.classList.remove('is-open');
  metaPanel.setAttribute('aria-hidden', 'true');
  galleryView.setAttribute('aria-hidden', 'false');
  detailView.setAttribute('aria-hidden', 'true');
  detailView.classList.remove('is-entering');
  document.querySelector('.main-nav [data-home]')?.classList.add('is-active');
  document.querySelector('#works-link')?.classList.remove('is-active');
  sphere.setActive(true);
  if (push) history.pushState({ gallery: true }, '', '#gallery');
}

const sphereOptions = {
  onSelect: (index) => openDetail(index),
  onContextMenu: ({ photoIndex, x, y }) => openContextMenu(photoIndex, x, y),
  onProgress: (progress) => {
    document.querySelector('#loader-progress').style.transform = `scaleX(${progress})`;
  },
  onReady: () => {
    document.querySelector('#loader-progress').style.transform = 'scaleX(1)';
    body.classList.add('is-ready');
  },
};

const sphere = createSphere(document.querySelector('#sphere'), sphereOptions);

/* ============================================================
   LED 连接控制
   ============================================================ */
const ledLink = document.querySelector('#led-link');
const ledDot = document.querySelector('#led-dot');
const ledLabel = document.querySelector('#led-label');

function updateLedUI({ connected, state } = {}) {
  if (!ledLink) return;
  const on = Boolean(connected);
  ledLink.classList.toggle('is-connected', on);
  ledLink.setAttribute('aria-pressed', String(on));
  if (!ledLabel) return;
  if (state === 'connecting') ledLabel.textContent = 'LED…';
  else if (on) ledLabel.textContent = 'LED ON';
  else ledLabel.textContent = 'LED';
}

led.onState(updateLedUI);
updateLedUI({ connected: false });

if (!ledLink) {
  console.warn('[LED] 缺少 #led-link 按钮，跳过 LED 功能绑定');
} else {
  if (!led.isSupported()) {
    ledLink.disabled = true;
    ledLink.title = '此浏览器不支持 Web Serial，请使用 Chrome / Edge';
  }

  ledLink.addEventListener('click', async () => {
    try {
      if (ledLink.classList.contains('is-connected')) await led.disconnect();
      else await led.connect();
    } catch (err) {
      if (err?.name === 'NotFoundError') return;
      console.error(err);
      if (ledLabel) ledLabel.textContent = 'LED ×';
      setTimeout(() => updateLedUI({ connected: false }), 1800);
    }
  });
}

/* ============================================================
   颜色卡片：提取当前图主色 → 点哪个发哪个给 Arduino
   ============================================================ */
const colorCache = new Map();
let colorToken = 0;

function getPhotoColors(src) {
  if (colorCache.has(src)) return colorCache.get(src);
  const promise = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        resolve(extractDominantColors(img, 6));
      } catch (err) {
        console.warn('主色提取失败', src, err);
        resolve([]);
      }
    };
    img.onerror = () => resolve([]);
    img.src = src;
  });
  colorCache.set(src, promise);
  return promise;
}

async function renderColors(photo) {
  if (!projectColors) return;
  const token = ++colorToken;
  projectColors.classList.remove('is-empty');
  projectColors.classList.add('is-loading');
  projectColors.innerHTML =
    '<div class="color-skeleton"></div><div class="color-skeleton"></div><div class="color-skeleton"></div>';

  const colors = await getPhotoColors(photo.src);
  if (token !== colorToken) return;

  projectColors.classList.remove('is-loading');
  projectColors.innerHTML = '';

  if (!colors.length) {
    projectColors.classList.add('is-empty');
    return;
  }

  colors.forEach((color) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'color-tile';
    tile.dataset.hex = color.hex;
    tile.innerHTML = `
      <span class="color-tile-swatch" style="background:${color.hex}"></span>
      <span class="color-tile-info">
        <span class="color-tile-hex">${color.hex}</span>
        <span class="color-tile-pct">${color.percentage.toFixed(1)}%</span>
        <span class="color-tile-hint">→ LED</span>
      </span>
    `;
    tile.addEventListener('click', (event) => {
      event.stopPropagation();
      sendColorToLed(color, tile, false);
    });
    projectColors.appendChild(tile);
  });

  // 自动发送第一个颜色给 LED（占比最大）
  const firstTile = projectColors.querySelector('.color-tile');
  if (firstTile) {
    sendColorToLed(colors[0], firstTile, true);
  }
}

function sendColorToLed(color, tile, isAuto = false) {
  // 即使没连接，也先把颜色存在内存里，等连上时自动补发
  led.setColor(color.rgb.r, color.rgb.g, color.rgb.b);

  const connected = ledLink?.classList.contains('is-connected');
  
  if (!connected) {
    // 如果是自动切图触发的，不显示“连接后发送”提示，避免疯狂闪烁
    if (!isAuto) {
      const hint = tile.querySelector('.color-tile-hint');
      if (hint) {
        hint.textContent = '连接后发送';
        setTimeout(() => { hint.textContent = '→ LED'; }, 1400);
      }
    }
    return;
  }

  projectColors.querySelectorAll('.color-tile').forEach((el) => {
    el.classList.toggle('is-sent', el === tile);
  });
  if (ledLabel) {
    ledLabel.textContent = 'LED ON';
  }
}

/* ============================================================
   详情页删除按钮（只对用户上传照片显示）
   ============================================================ */
const deleteButton = document.querySelector('#delete-button');

function updateDeleteButton(photo) {
  if (!deleteButton) return;
  const isUserPhoto = typeof photo?.id === 'string' && photo.id.startsWith('u');
  deleteButton.hidden = !isUserPhoto;
}

if (deleteButton) {
  deleteButton.addEventListener('click', async (event) => {
    event.stopPropagation();
    const photo = photos[currentIndex];
    if (!photo || !photo.id.startsWith('u')) return;
    if (!window.confirm(`Delete this memory?\n\n${photo.title} · ${photo.subtitle}`)) return;

    const originalLabel = deleteButton.innerHTML;
    deleteButton.disabled = true;
    deleteButton.innerHTML = 'DELETING…';

    try {
      await deleteUserPhoto(photo.id);
      history.replaceState(null, '', '#gallery');
      window.location.reload();
    } catch (err) {
      console.error('删除失败', err);
      alert('删除失败: ' + err.message);
      deleteButton.disabled = false;
      deleteButton.innerHTML = originalLabel;
    }
  });
}

/* ============================================================
   球体照片右键菜单（OPEN / DELETE）
   ============================================================ */
const contextMenu = document.querySelector('#photo-context-menu');
let contextPhotoIndex = -1;

function closeContextMenu() {
  if (!contextMenu) return;
  contextMenu.hidden = true;
  contextMenu.innerHTML = '';
  contextPhotoIndex = -1;
}

function openContextMenu(photoIndex, x, y) {
  if (!contextMenu) return;
  const photo = photos[photoIndex];
  if (!photo) return;

  contextPhotoIndex = photoIndex;
  contextMenu.innerHTML = '';

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'context-item';
  openBtn.textContent = 'OPEN';
  openBtn.addEventListener('click', () => {
    closeContextMenu();
    openDetail(photoIndex);
  });
  contextMenu.appendChild(openBtn);

  if (photo.id.startsWith('u')) {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'context-item is-danger';
    delBtn.textContent = 'DELETE';
    delBtn.addEventListener('click', async () => {
      closeContextMenu();
      if (!window.confirm(`Delete this memory?\n\n${photo.title} · ${photo.subtitle}`)) return;
      try {
        await deleteUserPhoto(photo.id);
        history.replaceState(null, '', '#gallery');
        window.location.reload();
      } catch (err) {
        console.error('删除失败', err);
        alert('删除失败: ' + err.message);
      }
    });
    contextMenu.appendChild(delBtn);
  }

  contextMenu.hidden = false;
  contextMenu.style.left = '0px';
  contextMenu.style.top = '0px';

  const rect = contextMenu.getBoundingClientRect();
  const pad = 8;
  let left = x;
  let top = y;
  if (left + rect.width + pad > window.innerWidth) left = window.innerWidth - rect.width - pad;
  if (top + rect.height + pad > window.innerHeight) top = window.innerHeight - rect.height - pad;
  if (left < pad) left = pad;
  if (top < pad) top = pad;
  contextMenu.style.left = `${left}px`;
  contextMenu.style.top = `${top}px`;
}

document.addEventListener(
  'pointerdown',
  (event) => {
    if (!contextMenu || contextMenu.hidden) return;
    if (contextMenu.contains(event.target)) return;
    closeContextMenu();
  },
  true,
);

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeContextMenu();
});

window.addEventListener('blur', closeContextMenu);
window.addEventListener('resize', closeContextMenu);

/* ============================================================
   初始化与事件绑定（先绑定按钮，最后渲染，避免抛错阻断绑定）
   ============================================================ */

document.querySelectorAll('[data-home]').forEach((link) => {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    closeDetail();
  });
});
document.querySelector('#works-link').addEventListener('click', () => openDetail(currentIndex));
document.querySelector('#previous-button').addEventListener('click', (event) => {
  event.stopPropagation();
  setCurrent(currentIndex - 1);
});
document.querySelector('#next-button').addEventListener('click', (event) => {
  event.stopPropagation();
  setCurrent(currentIndex + 1);
});
document.querySelector('#close-button').addEventListener('click', (event) => {
  event.stopPropagation();
  closeDetail();
});
document.querySelector('#project-button').addEventListener('click', (event) => {
  event.stopPropagation();
  window.open(photos[currentIndex].src, '_blank', 'noopener,noreferrer');
});

metaPanel.addEventListener('click', (event) => event.stopPropagation());
detailView.addEventListener('click', () => {
  if (detailView.classList.contains('is-open')) togglePanel(false);
});

document.querySelector('#info-link').addEventListener('click', () => infoDialog.showModal());
document.querySelector('#info-close').addEventListener('click', () => infoDialog.close());
infoDialog.addEventListener('click', (event) => {
  if (event.target === infoDialog) infoDialog.close();
});

let swipeStart = null;
carousel.addEventListener('pointerdown', (event) => {
  swipeStart = { x: event.clientX, y: event.clientY };
});
carousel.addEventListener('pointerup', (event) => {
  if (!swipeStart) return;
  const dx = event.clientX - swipeStart.x;
  const dy = event.clientY - swipeStart.y;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
    setCurrent(currentIndex + (dx < 0 ? 1 : -1));
    lastSwipe = Date.now();
  }
  swipeStart = null;
});

window.addEventListener('keydown', (event) => {
  if (infoDialog.open) return;
  if (event.key === 'Escape') {
    if (detailView.classList.contains('is-open')) togglePanel(false);
    else if (detailOpen) closeDetail();
    else closeContextMenu();
  }
  if (detailOpen && event.key === 'ArrowLeft') setCurrent(currentIndex - 1);
  if (detailOpen && event.key === 'ArrowRight') setCurrent(currentIndex + 1);
});

function syncWithLocation() {
  const id = location.hash.slice(1);
  const index = photos.findIndex((photo) => photo.id === id);
  if (index >= 0) openDetail(index, { push: false, immediate: !detailOpen });
  else closeDetail({ push: false });
}
window.addEventListener('popstate', syncWithLocation);

window.addEventListener('resize', () => {
  if (detailOpen) requestAnimationFrame(updatePanelMetrics);
});

// 最后才初始化渲染
renderCarousel(true);
document.querySelector('.slide-counter span:last-child').textContent =
  String(photos.length).padStart(2, '0');

const initialIndex = photos.findIndex((photo) => photo.id === location.hash.slice(1));
if (initialIndex >= 0) openDetail(initialIndex, { push: false, immediate: true });
else history.replaceState({ gallery: true }, '', '#gallery');