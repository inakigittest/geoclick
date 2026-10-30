import { LayerGroup, LayersControl, TileLayer } from 'react-leaflet'

const ESRI_ATTRIBUTION = 'Tiles &copy; Esri'
const ESRI_IMAGERY_SOURCE =
  'Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'

/** The two basemaps every GeoClick! map offers: imagery with place names (default) and streets. */
export function BaseLayers() {
  return (
    <LayersControl position="topright">
      <LayersControl.BaseLayer checked name="Satélite con nombres">
        <LayerGroup>
          <TileLayer
            attribution={`${ESRI_ATTRIBUTION} &mdash; ${ESRI_IMAGERY_SOURCE}`}
            url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
          />
          <TileLayer
            url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
            maxZoom={19}
          />
        </LayerGroup>
      </LayersControl.BaseLayer>
      <LayersControl.BaseLayer name="Calles">
        <TileLayer
          attribution={`${ESRI_ATTRIBUTION} &mdash; Source: Esri, DeLorme, NAVTEQ, USGS, Intermap, iPC, NRCAN, Esri Japan, METI, Esri China (Hong Kong), Esri (Thailand), TomTom`}
          url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"
          maxZoom={19}
        />
      </LayersControl.BaseLayer>
    </LayersControl>
  )
}
