// 1) BASIC MAP SETUP (Hawaiʻi-centered)
const map = L.map("map").setView([20.8, -157.5], 7);

// Adding Basemap tile layers (CartoDB and OSM)
const baseLayers = {
  "Carto Dark": L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", { attribution: '&copy; CARTO' }),
  "Carto Light": L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", { attribution: '&copy; CARTO' }),
  "OSM": L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: '&copy; OSM' })
};

baseLayers["Carto Dark"].addTo(map);
L.control.layers(baseLayers, null, { collapsed: false }).addTo(map);

const GEOJSON_PATH = "Data/may_dec_ED.geojson";

//Establish layers based on field variables, linking opiod rate values and raw counts together under a single key for easier management. 
// Also includes the color palette for each layer (6-class quantiles).
const layerConfigs = {
  "opioid": { 
    label: "Opioid Overdoses", 
    field: "opioidOD_n", 
    rateField: "Opioidp1000", 
    palette: [ "#c6dbef", "#9ecae1", "#6baed6", "#2171b5"] // 4 colors
  },
  "stimulant": { 
    label: "Stimulant Overdoses", 
    field: "stimOD_n", 
    rateField: "StimP1000", 
    palette: ["#fee0d2", "#fc9272", "#fb6a4a", "#cb181d"] // 4 colors
  },
  "benzo": { 
    label: "Benzodiazepine Overdoses", 
    field: "Benzo_OD_", 
    rateField: "Benzop1000", 
    palette: ["#e5f5e0", "#a1d99b", "#41ab5d", "#006d2c"] // 4 colors
  }
};
// Currentkey checks the layerConfigs object to determine which field to use for styling and popups,
//  Geolayer is the Leaflet layer for the GeoJSON data, cachedData stores the loaded GeoJSON for reuse, 
// and currentBreaks holds the quantile break values for the currently selected layer.
let currentKey = "opioid"; // Default view
let geoLayer = null;
let cachedData = null;
let currentBreaks = [];

// Helper function to format numbers for display in the legend and popups, handling both counts and rates appropriately.
function formatNumber(v) {
  if (!Number.isFinite(v)) return "No data";
  return v % 1 === 0 ? v.toLocaleString() : v.toFixed(2);
}

// Styling uses the 'field' property for coloring the polygons
function getStyle(feature) {
  const cfg = layerConfigs[currentKey];
  const val = feature.properties[cfg.field];
  
  return {
    fillColor: getColor(val, currentBreaks, cfg.palette),
    weight: 1,
    opacity: 1,
    color: 'white',
    fillOpacity: 0.7
  };
}

function getColor(v, breaks, palette) {
  // If data is missing (N/A, null, or undefined), return fully transparent
  if (v === null || v === undefined || !Number.isFinite(v)) {
    return 'rgba(0,0,0,0)'; 
  }

  for (let i = 0; i < breaks.length; i++) {
    if (v <= breaks[i]) return palette[i];
  }

  return palette[palette.length - 1];
}
//when the layer is switched, this function recalculates the quantile breaks for the new field and
//  updates both the map styling and the legend accordingly.
function updateMap() {
  const cfg = layerConfigs[currentKey];
  const vals = cachedData.features.map(f => f.properties[cfg.field]);
  
  // Only use valid numbers for calculating the 4 bins
  const sorted = [...vals].filter(v => Number.isFinite(v)).sort((a, b) => a - b);
  
  // This automatically adjusts to the length of the palette (now 4)
  const numBins = cfg.palette.length;
  currentBreaks = Array.from({ length: numBins }, (_, i) => {
    const idx = Math.floor(((i + 1) / numBins) * (sorted.length - 1));
    return sorted[idx];
  });

  geoLayer.setStyle(getStyle);
  updateLegend(cfg, currentBreaks);
}

const legend = L.control({ position: 'bottomright' });
legend.onAdd = () => {
  const div = L.DomUtil.create('div', 'info-box legend');
  div.id = "legend-content";
  return div;
};
legend.addTo(map);

function updateLegend(cfg, breaks) {
  const container = document.getElementById("legend-content");
  let html = `<div style="margin-bottom:8px"><strong>${cfg.label} (Count)</strong></div>`;
  
  // Data bins
  breaks.forEach((brk, i) => {
    const startVal = i === 0 ? 0 : breaks[i-1];
    html += `
      <div class="legend-row">
        <div class="legend-swatch" style="background:${cfg.palette[i]}"></div>
        <div class="legend-text">${formatNumber(startVal)} &ndash; ${formatNumber(brk)}</div>
      </div>`;
  });

  // N/A entry
  html += `
    <hr style="margin: 5px 0; border-top: 1px solid #ddd;">
    <div class="legend-row">
      <div class="legend-swatch" style="background: white; border: 1px dashed #ccc;"></div>
      <div class="legend-text">No Data / N/A</div>
    </div>`;

  container.innerHTML = html;
}

// UI control for switching between the different overdose types, pulling the appropriate field and color palette from the layerConfigs object based on the currentKey value.
const dataSelector = L.control({ position: 'topright' });
dataSelector.onAdd = () => {
  const div = L.DomUtil.create('div', 'info-box selector-box');
  const options = Object.keys(layerConfigs).map(key => 
    `<option value="${key}" ${key === currentKey ? 'selected' : ''}>${layerConfigs[key].label}</option>`
  ).join('');
  div.innerHTML = `<select id="dataAttribute" style="width:100%">${options}</select>`;
  L.DomEvent.disableClickPropagation(div);
  return div;
};
dataSelector.addTo(map);

//Fecthing and storing geojson data, creating the Leaflet layer with appropriate styling and interactivity,
//  and fitting the map to the layer bounds.
//On each feature, w/ mouse on drives pop ups and styling changes to allow interactivity and data exploration.
fetch(GEOJSON_PATH)
  .then(res => res.json())
  .then(data => {
    cachedData = data;
    geoLayer = L.geoJSON(data, {
      style: getStyle,
      onEachFeature: (feature, layer) => {
        layer.on({
          mouseover: (e) => {
            e.target.setStyle({ weight: 3, color: '#666', fillOpacity: 0.9 });
          },
          mouseout: (e) => {
            geoLayer.resetStyle(e.target);
          },
          click: (e) => {
            const cfg = layerConfigs[currentKey];
            const props = feature.properties;
            
            // Logic: Pull BOTH the coloring value (rate) and the static count for the popup
            const city = props.PO_NAME || props.CITY || "Unknown City"; // Fallback if PO_NAME is missing
            const zcta = props.zcta || props.ZIP_CODE || "N/A";
            //Date Values: Pull both the count and the rate for display in the popup, formatting them appropriately
            const countVal = formatNumber(props[cfg.field]);
            const rateVal = formatNumber(props[cfg.rateField]);
            
           layer.bindPopup(`
                <div style="text-align:center; min-width: 160px;">
                  <span style="font-size: 1.2em; font-weight: bold; display: block; margin-bottom: 2px;">
                    ${city}
                  </span>
                  <span style="color: #666; font-size: 0.9em;">ZCTA: ${zcta}</span>
                  <hr style="margin: 8px 0; border: 0; border-top: 1px solid #ccc;">
                  <div style="margin-top: 5px;">
                    <b>${cfg.label}:</b> ${countVal}<br>
                    <b>${cfg.label} per 1,000 ED Admissions:</b> ${rateVal}<br>
                    
                  </div>
                </div>
            `).openPopup();
          }
        });
      }
    }).addTo(map);

    map.fitBounds(geoLayer.getBounds());
    updateMap();
  });

// Event listener to switch themes - Scans for currentKey in the layerConfigs object to determine which field 
// to use for styling and popups,
document.addEventListener('change', (e) => {
  if (e.target.id === 'dataAttribute') {
    currentKey = e.target.value;
    updateMap();
  }
});