/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

interface LocationPickerMapProps {
  onLocationSelected: (lat: number, lng: number) => void;
  defaultLocation?: { lat: number; lng: number };
}

export default function LocationPickerMap({
  onLocationSelected,
  defaultLocation = { lat: 5.6, lng: 12.0 }
}: LocationPickerMapProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [defaultLocation.lat, defaultLocation.lng],
      zoom: 6,
      minZoom: 5,
      maxZoom: 18,
      scrollWheelZoom: true,
      zoomControl: false,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      subdomains: "abcd",
      maxZoom: 20,
    }).addTo(map);

    mapInstanceRef.current = map;

    // Default icon since we might not have a nice custom html one here
    const getCustomIcon = () => {
      return L.divIcon({
        className: "custom-leaflet-pin",
        html: `
          <div class="relative group cursor-pointer flex items-center justify-center">
            <div class="absolute h-9 w-9 rounded-full bg-primary opacity-20 animate-ping duration-1000"></div>
            <div class="h-6 w-6 rounded-full border-2 border-white shadow-md bg-primary flex items-center justify-center scale-100 group-hover:scale-110 transition-transform">
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
            </div>
            <div class="absolute -bottom-1 h-2 w-2 rotate-45 bg-primary border-r border-b border-white opacity-90"></div>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 36], // Point at the bottom!
      });
    };

    const marker = L.marker([defaultLocation.lat, defaultLocation.lng], { 
      icon: getCustomIcon(),
      draggable: true
    }).addTo(map);
    
    markerRef.current = marker;

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onLocationSelected(pos.lat, pos.lng);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      onLocationSelected(e.latlng.lat, e.latlng.lng);
    });

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(mapContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  return (
    <div className="w-full h-full relative group">
       <div ref={mapContainerRef} className="w-full h-full rounded-xl z-0 absolute inset-0" />
       
       <div className="absolute top-4 left-4 z-[999] bg-white/90 backdrop-blur-md px-4 py-2 rounded-lg shadow-sm border border-gray-200 text-xs font-semibold text-gray-700 font-sans pointer-events-none transition-opacity group-hover:opacity-20 hover:!opacity-100">
          Click on the map or drag the pin to pinpoint the exact location
       </div>
    </div>
  );
}
