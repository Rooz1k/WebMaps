const loadingElement = document.getElementById('loading');
const infoElement = document.getElementById('info');
const popupElement = document.getElementById('popup');

if (!ol || !ol.source?.GeoTIFF) {
  loadingElement.innerHTML = "Ошибка: Не удалось загрузить OpenLayers или GeoTIFF источник";
  throw new Error("OpenLayers или GeoTIFF источник не загружен");
}

// Цвета геологических подразделений (по полю Тип из ПР №1)
const GEOLOGY_COLORS = {
  "Q":    "rgba(220, 226, 198, 0.78)",
  "N":    "rgba(247, 232, 122, 0.78)",
  "P2t":  "rgba(231, 210, 184, 0.78)",
  "P2kz": "rgba(233, 217, 164, 0.78)",
  "P2u":  "rgba(232, 185, 138, 0.78)",
  "P1k":  "rgba(242, 223, 184, 0.78)",
  "P1ar": "rgba(220, 150, 86, 0.78)",
  "C2+3": "rgba(155, 176, 179, 0.78)",
  "C1":   "rgba(124, 150, 160, 0.78)",
  "D":    "rgba(166, 110, 78, 0.78)",
  "V":    "rgba(236, 192, 196, 0.78)",
  "R3":   "rgba(236, 158, 155, 0.78)"
};

// Базовая карта (OSM) + масштабная линейка, полноэкранный режим, координаты курсора
const mousePosControl = new ol.control.MousePosition({
  coordinateFormat: (coord) => `${coord[1].toFixed(4)}° N, ${coord[0].toFixed(4)}° E`,
  projection: 'EPSG:4326',
  target: document.getElementById('mousePosition'),
  placeholder: 'наведите на карту'
});

const map = new ol.Map({
  target: 'map',
  controls: ol.control.defaults.defaults().extend([
    new ol.control.ScaleLine({ units: 'metric' }),
    new ol.control.FullScreen(),
    mousePosControl
  ]),
  layers: [
    new ol.layer.Tile({
      source: new ol.source.OSM(),
    }),
  ],
  view: new ol.View({
    center: ol.proj.fromLonLat([56.45, 53.50]),
    zoom: 9,
  }),
});

// Всплывающее окно (Popup — п. 21)
const popupOverlay = new ol.Overlay({
  element: popupElement,
  positioning: 'bottom-center',
  stopEvent: false,
  offset: [0, -12],
});
map.addOverlay(popupOverlay);

map.on('singleclick', function (evt) {
  const feature = map.forEachFeatureAtPixel(evt.pixel, (f) => f);
  if (!feature) {
    popupElement.style.display = 'none';
    return;
  }
  const props = feature.getProperties();
  let html = '';
  if (props['Тип']) {
    html += `<b>Геология: ${props['Тип']}</b>`;
    if (props.id) html += `<div class="popup-row">Код id: ${props.id}</div>`;
  } else {
    html += `<b>${props.name || 'Объект карты'}</b>`;
    if (props.territory) html += `<div class="popup-row">Территория: ${props.territory}</div>`;
    if (props.id) html += `<div class="popup-row">ID: ${props.id}</div>`;
  }
  popupElement.innerHTML = html;
  popupElement.style.display = 'block';
  popupOverlay.setPosition(evt.coordinate);
});

// Переменные слоёв
let currentLayer = null;
let geoTiffLayer1 = null;
let geojsonLayer = null;
let geoTiffLayer2 = null;
let geoTiffLayer4 = null;
let geoTiffLayer5 = null;
let esriLayer = null;
let topoLayer = null;
let heatmapLayer = null;

// Векторные слои
let pointsLayer = null;
let linesLayer = null;
let polygonsLayer = null;
let graticuleLayer = null;

// Состояние фильтров и прозрачности
let currentOpacity = 0.9;
let brightnessOn = false;
let contrastOn = false;

function updateInfo(text) {
  infoElement.innerHTML = '<h4>GeoTIFF Viewer</h4>' + (text || '...');
}

function setActiveButton(buttonId) {
  document.querySelectorAll('#rasterTab button').forEach(btn => {
    btn.classList.remove('active');
  });
  const activeBtn = document.getElementById(buttonId);
  if (activeBtn) activeBtn.classList.add('active');
}

function toggleVectorButton(buttonId, isActive) {
  const button = document.getElementById(buttonId);
  if (button) button.classList.toggle('active', isActive);
}

function removeCurrentLayer() {
  if (currentLayer) {
    map.removeLayer(currentLayer);
    currentLayer = null;
  }
}

function applyMapFilters() {
  const parts = [];
  if (brightnessOn) parts.push('brightness(1.25)');
  if (contrastOn) parts.push('contrast(1.30)');
  document.getElementById('map').style.filter = parts.join(' ');
}

function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildPolygonStyle() {
  const fillHex = document.getElementById('fillColor').value;
  const strokeHex = document.getElementById('strokeColor').value;
  const fillAlpha = Number(document.getElementById('fillOpacity').value) / 100;
  const strokeW = Number(document.getElementById('strokeWidth').value);
  return new ol.style.Style({
    stroke: new ol.style.Stroke({
      color: strokeHex,
      width: strokeW,
      lineDash: [3, 5]
    }),
    fill: new ol.style.Fill({
      color: hexToRgba(fillHex, fillAlpha)
    })
  });
}

function fitToGeoTIFF(geoTiffSource, layerName = '') {
  return new Promise((resolve) => {
    const tryFit = () => {
      if (geoTiffSource.getState() === 'ready') {
        const viewConfig = geoTiffSource.getView();
        let extent = viewConfig?.extent || (geoTiffSource.getTileGrid ? geoTiffSource.getTileGrid().getExtent() : null);
        if (extent && !extent.some(c => !isFinite(c))) {
          map.getView().fit(extent, {
            padding: [60, 290, 60, 60],
            maxZoom: 18,
            duration: 1200,
          });
          resolve(true);
        } else {
          setTimeout(tryFit, 400);
        }
      } else if (geoTiffSource.getState() === 'error') {
        resolve(false);
      } else {
        setTimeout(tryFit, 400);
      }
    };
    tryFit();
  });
}

// ===== 5 ОСНОВНЫХ СЛОЁВ =====
async function loadLayer1() {
  try {
    removeCurrentLayer();
    if (!geoTiffLayer1) {
      updateInfo("Загрузка БПЛА (0.05 M)...");
      const resp = await fetch("my1_rgb_fixed.tif");
      if (!resp.ok) throw new Error(`Файл не найден: ${resp.status}`);
      const src = new ol.source.GeoTIFF({
        sources: [{ url: "my1_rgb_fixed.tif", bands: [1, 2, 3] }],
        normalize: true,
      });
      geoTiffLayer1 = new ol.layer.WebGLTile({ source: src, opacity: currentOpacity });
      await fitToGeoTIFF(src, 'my1_rgb_fixed');
    }
    geoTiffLayer1.setOpacity(currentOpacity);
    map.addLayer(geoTiffLayer1);
    currentLayer = geoTiffLayer1;
    if (geoTiffLayer1.getSource().getState() === 'ready') fitToGeoTIFF(geoTiffLayer1.getSource(), 'my1_rgb_fixed');
    setActiveButton('layer1');
    updateInfo("Активный слой: БПЛА (0.05 M)");
    loadingElement.style.display = "none";
  } catch (err) {
    console.error(err);
    updateInfo("Ошибка загрузки БПЛА: " + err.message);
    loadingElement.style.display = "none";
  }
}

async function loadLayer2() {
  try {
    removeCurrentLayer();
    if (!geojsonLayer) {
      updateInfo("Загрузка геологии...");
      const resp = await fetch("3.geojson");
      if (!resp.ok) throw new Error(`Файл не найден: ${resp.status}`);
      const src = new ol.source.Vector({
        url: "3.geojson",
        format: new ol.format.GeoJSON()
      });
      // Раскраска GeoJSON по полю Тип + подписи индексов (п. 18 и п. 20)
      geojsonLayer = new ol.layer.Vector({
        source: src,
        opacity: currentOpacity,
        style: function (feature) {
          const code = feature.get('Тип') || '';
          return new ol.style.Style({
            stroke: new ol.style.Stroke({ color: '#37474f', width: 1.5 }),
            fill: new ol.style.Fill({ color: GEOLOGY_COLORS[code] || 'rgba(0, 137, 123, 0.35)' }),
            text: new ol.style.Text({
              text: code,
              font: 'bold 12px "Fira Sans", Arial, sans-serif',
              fill: new ol.style.Fill({ color: '#1a1a1a' }),
              stroke: new ol.style.Stroke({ color: '#ffffff', width: 3 }),
              overflow: true
            })
          });
        }
      });
      src.on('change', function () {
        if (src.getState() === 'ready') {
          const extent = src.getExtent();
          if (extent && extent[0] !== Infinity) {
            map.getView().fit(extent, { padding: [60, 290, 60, 60], maxZoom: 13, duration: 1000 });
          }
        }
      });
    }
    geojsonLayer.setOpacity(currentOpacity);
    map.addLayer(geojsonLayer);
    currentLayer = geojsonLayer;
    if (geojsonLayer.getSource().getState() === 'ready') {
      const extent = geojsonLayer.getSource().getExtent();
      if (extent && extent[0] !== Infinity) {
        map.getView().fit(extent, { padding: [60, 290, 60, 60], maxZoom: 13, duration: 1000 });
      }
    }
    setActiveButton('layer2');
    updateInfo("Активный слой: Геология (Ишимбайский район)");
  } catch (err) {
    console.error(err);
    updateInfo("Ошибка загрузки геологии: " + err.message);
  }
}

async function loadLayer3() {
  try {
    removeCurrentLayer();
    if (!geoTiffLayer2) {
      updateInfo("Загрузка Landsat RGB (30M)...");
      const resp = await fetch("Landsat.tif");
      if (!resp.ok) throw new Error(`Файл не найден: ${resp.status}`);
      const src = new ol.source.GeoTIFF({
        sources: [{ url: "Landsat.tif", bands: [1, 2, 3] }],
        normalize: true,
      });
      geoTiffLayer2 = new ol.layer.WebGLTile({ source: src, opacity: currentOpacity });
      await fitToGeoTIFF(src, 'Landsat');
    }
    geoTiffLayer2.setOpacity(currentOpacity);
    map.addLayer(geoTiffLayer2);
    currentLayer = geoTiffLayer2;
    if (geoTiffLayer2.getSource().getState() === 'ready') fitToGeoTIFF(geoTiffLayer2.getSource(), 'Landsat');
    setActiveButton('layer3');
    updateInfo("Активный слой: Landsat RGB (30M)");
  } catch (err) {
    console.error(err);
    updateInfo("Ошибка загрузки Landsat RGB: " + err.message);
  }
}

async function loadLayer4() {
  try {
    removeCurrentLayer();
    if (!geoTiffLayer4) {
      updateInfo("Загрузка Landsat NSA (30M)...");
      const resp = await fetch("Sentinal.tif");
      if (!resp.ok) throw new Error(`Файл не найден: ${resp.status}`);
      const src = new ol.source.GeoTIFF({
        sources: [{ url: "Sentinal.tif", bands: [1, 2, 3] }],
        normalize: true,
      });
      geoTiffLayer4 = new ol.layer.WebGLTile({ source: src, opacity: currentOpacity });
      await fitToGeoTIFF(src, 'Sentinal');
    }
    geoTiffLayer4.setOpacity(currentOpacity);
    map.addLayer(geoTiffLayer4);
    currentLayer = geoTiffLayer4;
    if (geoTiffLayer4.getSource().getState() === 'ready') fitToGeoTIFF(geoTiffLayer4.getSource(), 'Sentinal');
    setActiveButton('layer4');
    updateInfo("Активный слой: Landsat NSA (30M)");
  } catch (err) {
    console.error(err);
    updateInfo("Ошибка загрузки Landsat NSA: " + err.message);
  }
}

async function loadLayer5() {
  try {
    removeCurrentLayer();
    if (!geoTiffLayer5) {
      updateInfo("Загрузка SRTM (30M)...");
      const resp = await fetch("Umbra3.tif");
      if (!resp.ok) throw new Error(`Файл не найден: ${resp.status}`);
      const src = new ol.source.GeoTIFF({
        sources: [{ url: "Umbra3.tif", bands: [1, 2, 3], min: 0, max: 255 }],
        normalize: true,
        wrapX: false,
      });
      geoTiffLayer5 = new ol.layer.WebGLTile({ source: src, opacity: currentOpacity });
      await fitToGeoTIFF(src, 'SRTM');
    }
    geoTiffLayer5.setOpacity(currentOpacity);
    map.addLayer(geoTiffLayer5);
    currentLayer = geoTiffLayer5;
    if (geoTiffLayer5.getSource().getState() === 'ready') fitToGeoTIFF(geoTiffLayer5.getSource(), 'SRTM');
    setActiveButton('layer5');
    updateInfo("Активный слой: SRTM (30M)");
  } catch (err) {
    console.error(err);
    updateInfo("Ошибка загрузки SRTM: " + err.message);
  }
}

// ===== НОВЫЕ СЛОИ (п. 15) =====
function loadEsriLayer() {
  removeCurrentLayer();
  if (!esriLayer) {
    esriLayer = new ol.layer.Tile({
      opacity: currentOpacity,
      source: new ol.source.XYZ({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attributions: 'Tiles © Esri'
      })
    });
  }
  esriLayer.setOpacity(currentOpacity);
  map.addLayer(esriLayer);
  currentLayer = esriLayer;
  map.getView().animate({ center: ol.proj.fromLonLat([56.45, 53.50]), zoom: 10, duration: 900 });
  setActiveButton('layer6');
  updateInfo("Активный слой: Спутниковая карта Esri");
}

function loadTopoLayer() {
  removeCurrentLayer();
  if (!topoLayer) {
    topoLayer = new ol.layer.Tile({
      opacity: currentOpacity,
      source: new ol.source.XYZ({
        url: 'https://{a-c}.tile.opentopomap.org/{z}/{x}/{y}.png',
        attributions: '© OpenTopoMap'
      })
    });
  }
  topoLayer.setOpacity(currentOpacity);
  map.addLayer(topoLayer);
  currentLayer = topoLayer;
  map.getView().animate({ center: ol.proj.fromLonLat([56.45, 53.50]), zoom: 10, duration: 900 });
  setActiveButton('layer7');
  updateInfo("Активный слой: Топографическая карта");
}

function loadHeatmapLayer() {
  removeCurrentLayer();
  if (!heatmapLayer) {
    heatmapLayer = new ol.layer.Heatmap({
      source: new ol.source.Vector({
        url: 'points.geojson',
        format: new ol.format.GeoJSON()
      }),
      blur: 22,
      radius: 14,
      opacity: currentOpacity
    });
  }
  heatmapLayer.setOpacity(currentOpacity);
  map.addLayer(heatmapLayer);
  currentLayer = heatmapLayer;
  map.getView().animate({ center: ol.proj.fromLonLat([56.25, 53.48]), zoom: 10, duration: 900 });
  setActiveButton('layer8');
  updateInfo("Активный слой: Тепловая карта точек");
}

// ===== ВЕКТОРНЫЕ СЛОИ (условные знаки п. 19 + подписи п. 20) =====
async function togglePoints() {
  if (pointsLayer) {
    map.removeLayer(pointsLayer);
    pointsLayer = null;
    toggleVectorButton('togglePoints', false);
    return;
  }
  pointsLayer = new ol.layer.Vector({
    zIndex: 30,
    source: new ol.source.Vector({
      url: "points.geojson",
      format: new ol.format.GeoJSON()
    }),
    style: (feature) => new ol.style.Style({
      image: new ol.style.RegularShape({
        points: 5,
        radius: 9,
        radius2: 4,
        fill: new ol.style.Fill({ color: 'gold' }),
        stroke: new ol.style.Stroke({ color: '#333', width: 1.5 })
      }),
      text: new ol.style.Text({
        text: feature.get('name') || '',
        offsetY: -16,
        font: 'bold 11px "Fira Sans", Arial, sans-serif',
        fill: new ol.style.Fill({ color: '#111' }),
        stroke: new ol.style.Stroke({ color: '#fff', width: 3 })
      })
    })
  });
  map.addLayer(pointsLayer);
  toggleVectorButton('togglePoints', true);
}

async function toggleLines() {
  if (linesLayer) {
    map.removeLayer(linesLayer);
    linesLayer = null;
    toggleVectorButton('toggleLines', false);
    return;
  }
  linesLayer = new ol.layer.Vector({
    zIndex: 25,
    source: new ol.source.Vector({
      url: "lines.geojson",
      format: new ol.format.GeoJSON()
    }),
    style: new ol.style.Style({
      stroke: new ol.style.Stroke({
        color: '#d50000',
        width: 3,
        lineDash: [10, 6]
      })
    })
  });
  map.addLayer(linesLayer);
  toggleVectorButton('toggleLines', true);
}

async function togglePolygons() {
  if (polygonsLayer) {
    map.removeLayer(polygonsLayer);
    polygonsLayer = null;
    toggleVectorButton('togglePolygons', false);
    return;
  }
  polygonsLayer = new ol.layer.Vector({
    zIndex: 20,
    source: new ol.source.Vector({
      url: "polygons.geojson",
      format: new ol.format.GeoJSON()
    }),
    style: buildPolygonStyle()
  });
  map.addLayer(polygonsLayer);
  toggleVectorButton('togglePolygons', true);
}

function removeAllVectorLayers() {
  if (pointsLayer) { map.removeLayer(pointsLayer); pointsLayer = null; toggleVectorButton('togglePoints', false); }
  if (linesLayer) { map.removeLayer(linesLayer); linesLayer = null; toggleVectorButton('toggleLines', false); }
  if (polygonsLayer) { map.removeLayer(polygonsLayer); polygonsLayer = null; toggleVectorButton('togglePolygons', false); }
  popupElement.style.display = 'none';
  updateInfo("Векторные слои очищены");
}

// ===== ФИЛЬТРЫ И СЕТКА КООРДИНАТ (п. 16) =====
function toggleGrid() {
  const btn = document.getElementById('toggleGrid');
  if (graticuleLayer) {
    map.removeLayer(graticuleLayer);
    graticuleLayer = null;
    btn.classList.remove('on');
    return;
  }
  graticuleLayer = new ol.layer.Graticule({
    zIndex: 40,
    strokeStyle: new ol.style.Stroke({
      color: 'rgba(0, 77, 64, 0.55)',
      width: 1.2,
      lineDash: [4, 4]
    }),
    showLabels: true,
    wrapX: false
  });
  map.addLayer(graticuleLayer);
  btn.classList.add('on');
}

// ===== ПЕРЕКЛЮЧЕНИЕ ВКЛАДОК (Оформление 9 — п. 13) =====
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('current'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hide'));
    tab.classList.add('current');
    document.getElementById(tab.dataset.target).classList.remove('hide');
  });
});

// ===== ПРИВЯЗКА СОБЫТИЙ =====
document.getElementById('layer1').addEventListener('click', loadLayer1);
document.getElementById('layer2').addEventListener('click', loadLayer2);
document.getElementById('layer3').addEventListener('click', loadLayer3);
document.getElementById('layer4').addEventListener('click', loadLayer4);
document.getElementById('layer5').addEventListener('click', loadLayer5);
document.getElementById('layer6').addEventListener('click', loadEsriLayer);
document.getElementById('layer7').addEventListener('click', loadTopoLayer);
document.getElementById('layer8').addEventListener('click', loadHeatmapLayer);

document.getElementById('togglePoints').addEventListener('click', togglePoints);
document.getElementById('toggleLines').addEventListener('click', toggleLines);
document.getElementById('togglePolygons').addEventListener('click', togglePolygons);
document.getElementById('clearVectors').addEventListener('click', removeAllVectorLayers);

// Ползунок прозрачности активного слоя
document.getElementById('opacitySlider').addEventListener('input', (e) => {
  const val = Number(e.target.value);
  document.getElementById('opacityValue').textContent = val;
  currentOpacity = val / 100;
  if (currentLayer) currentLayer.setOpacity(currentOpacity);
});

// Палитра настройки цветов полигонов (п. 27)
['fillColor', 'strokeColor', 'fillOpacity', 'strokeWidth'].forEach(id => {
  document.getElementById(id).addEventListener('input', () => {
    if (polygonsLayer) polygonsLayer.setStyle(buildPolygonStyle());
  });
});

// Фильтры
document.getElementById('filterBrightness').addEventListener('click', (e) => {
  brightnessOn = !brightnessOn;
  e.target.classList.toggle('on', brightnessOn);
  applyMapFilters();
});
document.getElementById('filterContrast').addEventListener('click', (e) => {
  contrastOn = !contrastOn;
  e.target.classList.toggle('on', contrastOn);
  applyMapFilters();
});
document.getElementById('toggleGrid').addEventListener('click', toggleGrid);

// Ссылки (п. 22–23)
document.getElementById('openWiki').addEventListener('click', () => {
  window.open('https://ru.wikipedia.org/wiki/Ишимбайский_район', '_blank');
});
document.getElementById('openInfo').addEventListener('click', () => {
  window.location.href = 'info.html';
});

// Старт: загружаем первый слой
loadLayer1();
