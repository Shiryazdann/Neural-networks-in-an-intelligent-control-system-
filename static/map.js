// static/map.js
// Leaflet карта: движение + zoom включены принудительно

const map = L.map("map", {
  dragging: true,
  scrollWheelZoom: true,
  doubleClickZoom: true,
  boxZoom: true,
  keyboard: true,
  tap: true
}).setView([43.2389, 76.8897], 13); // Алматы

// Esri World Imagery (спутник)
L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  {
    maxZoom: 19,
    attribution: "Tiles © Esri"
  }
).addTo(map);

// Маркер "Сайран" (примерная точка)
L.marker([43.2266, 76.8706])
  .addTo(map)
  .bindPopup("10-ый микрорайон")
  .openPopup();

// На всякий случай включим управление явно (если где-то отключалось)
map.dragging.enable();
map.scrollWheelZoom.enable();
map.doubleClickZoom.enable();
map.boxZoom.enable();
map.keyboard.enable();

// Подсказка в консоли (можно удалить)
console.log("Leaflet map loaded. Dragging:", map.dragging.enabled());