'use strict';

const CLIMATE_GLAZING = {
  double: { label: 'Double low-e', u: 1.65, solar: 0.47, visible: 0.66 },
  triple: { label: 'Triple low-e', u: 1.0, solar: 0.36, visible: 0.55 }
};
const CLIMATE_HEAT_SETPOINT = 20, CLIMATE_COOL_SETPOINT = 26;
const CLIMATE_ATRIUM_MINIMUM_AIR = 8;
const AIR_HEAT_CAPACITY = 1206; // J/(m³·K)
const CLIMATE_GROUND_TEMPERATURE = 7;
const CLIMATE_STEPS = 6; // Ten-minute substeps under an hourly reporting clock.
const CLIMATE_STATION = 'https://climate.weather.gc.ca/climate_data/daily_data_e.html?StationID=50430&timeframe=2';
const CLIMATE_DAYS = {
  cold: { date: '2024-01-14', dayOfYear: 14, low: -36.2, high: -27.2,
    wind: 3.8, source: CLIMATE_STATION + '&Year=2024&Month=1' },
  hot: { date: '2018-08-10', dayOfYear: 222, low: 15.8, high: 36.5,
    wind: 2.6, source: CLIMATE_STATION + '&Year=2018&Month=8' }
};

// Use the station's observed daily extremes as bounds for a modeled hourly profile.
// Wind is assumed, and the solar estimate comes from a separate clear-sky model.
function climateWeatherDay(key) {
  const day = CLIMATE_DAYS[key] ?? CLIMATE_DAYS.cold, lowHour = key === 'hot' ? 5 : 8, highHour = key === 'hot' ? 16 : 15,
    range = day.high - day.low;
  return { ...day, temperatures: Array.from({ length: 24 }, (_, hour) => {
    if (hour >= lowHour && hour <= highHour)
      return day.low + range * (1 - Math.cos(Math.PI * (hour - lowHour) / (highHour - lowHour))) / 2;
    const time = hour < lowHour ? hour + 24 : hour;
    return day.high - range * (1 - Math.cos(Math.PI * (time - highHour) / (24 + lowHour - highHour))) / 2;
  }) };
}

// NOAA's fractional-year approximation. The clock is Calgary Mountain Standard Time
// throughout (UTC−7), so there is no summer daylight-saving discontinuity in the plot.
function climateSun(dayOfYear, hour) {
  const latitude = 51.045 * Math.PI / 180, longitude = -114.072,
    year = 2 * Math.PI / 365 * (dayOfYear - 1 + (hour - 12) / 24),
    declination = 0.006918 - 0.399912 * Math.cos(year) + 0.070257 * Math.sin(year) -
      0.006758 * Math.cos(2 * year) + 0.000907 * Math.sin(2 * year) -
      0.002697 * Math.cos(3 * year) + 0.00148 * Math.sin(3 * year),
    equation = 229.18 * (0.000075 + 0.001868 * Math.cos(year) - 0.032077 * Math.sin(year) -
      0.014615 * Math.cos(2 * year) - 0.040849 * Math.sin(2 * year)),
    trueSolarHour = hour + (equation + 4 * (longitude + 105)) / 60,
    hourAngle = (trueSolarHour - 12) * Math.PI / 12,
    up = Math.sin(latitude) * Math.sin(declination) + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle),
    east = -Math.cos(declination) * Math.sin(hourAngle),
    north = Math.cos(latitude) * Math.sin(declination) - Math.sin(latitude) * Math.cos(declination) * Math.cos(hourAngle);
  return { altitude: Math.asin(clamp(up, -1, 1)), azimuth: mod(Math.atan2(east, north), TAU) };
}

function climateClearSky(altitude) {
  if (altitude <= 0) return { direct: 0, diffuse: 0, horizontal: 0 };
  const sine = Math.sin(altitude), zenith = 90 - altitude * 180 / Math.PI,
    mass = 1 / (sine + 0.50572 * Math.pow(96.07995 - zenith, -1.6364)),
    direct = 1325 * Math.pow(0.73, Math.pow(mass, 0.678)),
    diffuse = 115 * Math.pow(sine, 0.55);
  return { direct, diffuse, horizontal: direct * sine + diffuse };
}

// Each floor has an enclosed core zone and a semi-outdoor atrium zone that includes
// the open circulation. Individual modules enter the study through their dock interfaces.
function climateEnvelope(model, winter = false) {
  const floors = model.layers.length, pitch = modelFloorPitch(model), r = model.r, R = model.R,
    site = model.sitePlan ?? null, canal = site?.canalAtrium,
    options = atriumEnvelopeOptions(model), sealMode = dockSealMode(model),
    ring = Math.PI * (R ** 2 - r ** 2), court = Math.PI * r ** 2,
    roof = model.feature?.ride?.roofPitch,
    crown = roof?.ridgeGlazingY ?? roof?.canopyRidgeY ?? roof?.eaveY ?? 0,
    eave = roof?.canopyEaveY ?? roof?.eaveY ?? crown,
    inner = Math.min(r - 0.1, model.feature?.ride?.platformRadius ?? 0),
    slope = Math.atan2(Math.max(0, crown - eave), r - inner),
    roofArea = Math.PI * (r ** 2 - inner ** 2) / Math.cos(slope),
    bearing = site?.angle ?? model.siteGeometry?.angle ?? 0,
    geometry = Array.from({ length: floors }, (_, f) => {
      const storey = buildStorey(model, f),
        availableHeight = Math.max(0, dockBayHead(storey) - dockWalkLevel(storey) - DOCK_ENTRY.shutterPocket),
        lobbySpans = lobbyHoles(model.lobby, f), voidSpan = lobbySpans.reduce((sum, [, half]) => sum + half * 2, 0),
        lobbyWall = Math.min(TAU * R * pitch, voidSpan * R * pitch),
        area = Math.max(1, ring - (f === 0 ? model.siteGeometry?.ringCutArea ?? 0 : (model.lobby.voidArea ?? 0) * Number(f === 1))),
        facet = Math.PI / Math.max(3, model.slotN),
        polygonLength = TAU * R * Math.sqrt(Math.tan(facet) / facet),
        perimeter = model.coreEnvelope === 'faceted' ? polygonLength : TAU * R,
        coreWall = Math.max(1, perimeter * pitch - lobbyWall),
        floorRooms = model.rooms.filter(q => q.f === f),
        enclosedArea = clamp(floorRooms.reduce((sum,q) => sum + q.area, 0), area * 0.12, area),
        roomEdge = floorRooms.filter(q => q.r <= r + 0.001).reduce((sum, q) => sum + q.end - q.start, 0),
        edge = clamp(1 - (roomEdge - voidSpan * 0.4) / TAU, 0.08, 1),
        bays = model.slots.filter(slot => slot.f === f && !slot.blocked);
      let shutter = 0, glazed = lobbyWall * 0.55, module = 0, open = 0;
      const glazedFaces = lobbySpans.map(([angle, half]) => ({ angle, area: R * half * 2 * pitch * 0.55 }));
      for (const slot of bays) {
        const { width } = dockBayOpening(model, slot),
          shutterArea = width * availableHeight,
          closure = DOCK_ENTRY.coreWidth * DOCK_ENTRY.coreHeight,
          occupied = slot.p !== EMPTY || slot.use === 'retail';
        if (sealMode === 'secured' || !dockInUse(slot)) shutter += shutterArea;
        else if (occupied) module += shutterArea;
        else {
          const glassArea = Math.max(0, width - DOCK_ENTRY.coreWidth) * DOCK_ENTRY.coreHeight +
            (sealMode === 'winter' ? closure : 0);
          glazed += glassArea;
          glazedFaces.push({ angle: slot.angle, area: glassArea });
          if (sealMode === 'summer') open += closure;
        }
      }
      return { area: enclosedArea, ringArea: area, volume: enclosedArea * pitch, edge,
        opaque: Math.max(0, coreWall + lobbyWall - (shutter + glazed + module + open)),
        shutter, glazed, module, open, glazedFaces };
    });
  const seasonalGlazing = winter && canal?.floorGlass && canal.mode === 'seasonal';
  return { floors, pitch, r, R, court, roofArea, deckArea: Math.PI * inner ** 2, slope, bearing, geometry, sealMode, ...options,
    atriumHeat: model.atriumHeat ?? 'off',
    openingArea: canal?.openingArea ?? 0, glazingArea: seasonalGlazing ? canal.openingArea : canal?.glazingArea ?? 0,
    residualOpenArea: seasonalGlazing ? 0 : canal?.residualOpenArea ?? canal?.openingArea ?? 0,
    canalOrientation: canal?.normalBearing ?? null, placed: Boolean(site) };
}

function climateWeatherAt(weather, hour) {
  const index = Math.floor(mod(hour, 24)), next = (index + 1) % 24, fraction = hour - Math.floor(hour),
    temperature = weather.temperatures[index] * (1 - fraction) + weather.temperatures[next] * fraction,
    wind = weather.winds ? (weather.winds[index] * (1 - fraction) + weather.winds[next] * fraction) : weather.wind ?? 3.2;
  return { temperature, wind, ...climateSun(weather.dayOfYear, hour) };
}

function climateIncident(weather, azimuth, slope) {
  const sky = climateClearSky(weather.altitude),
    beam = sky.direct * Math.max(0, Math.sin(weather.altitude) * Math.cos(slope) +
      Math.cos(weather.altitude) * Math.sin(slope) * Math.cos(weather.azimuth - azimuth)),
    diffuse = sky.diffuse * (1 + Math.cos(slope)) / 2 + sky.horizontal * 0.18 * (1 - Math.cos(slope)) / 2;
  return { beam, diffuse };
}

function climateRoofSun(envelope, weather, glazing) {
  const { slope, bearing, opaqueFraction, finMode, roofArea } = envelope;
  const sample = 24, { spacing, chord } = ATRIUM_FIN;
  const sky = climateClearSky(weather.altitude);
  let beam = 0, diffuse = 0, unshaded = 0;
  for (let i = 0; i < sample; i++) {
    const azimuth = -Math.PI / 2 + bearing + (i + 0.5) * TAU / sample,
      incident = climateIncident(weather, azimuth, slope),
      radialSun = Math.cos(weather.azimuth - azimuth), radial = radialSun * Math.cos(weather.altitude),
      tilt = atriumFinTilt(finMode, weather.altitude, radialSun);
    let clear = 1;
    if (tilt != null && weather.altitude > 0) {
      // The slats run across each roof strip. Project the solar ray into the
      // strip's radial section and compare the fin and sun directions there.
      const profile = Math.atan2(Math.sin(weather.altitude), radial),
        blocked = chord / spacing * Math.abs(Math.sin(profile - tilt)) / Math.max(0.16, Math.sin(profile));
      clear = clamp(1 - blocked, 0.08, 1);
    }
    beam += incident.beam * clear;
    diffuse += incident.diffuse * (tilt == null ? 1 : 1 - chord / spacing * (0.83 - 0.40 * Math.abs(Math.sin(tilt))));
    unshaded += incident.beam + incident.diffuse;
  }
  beam /= sample;
  diffuse /= sample;
  const transmittance = (1 - opaqueFraction) * 0.9, // Mullions occupy 10% of the opening.
    intercepted = Math.max(0, unshaded / sample - beam - diffuse);
  // The fins sit below the glass. Allow most intercepted solar energy to
  // return to the atrium as heat, after reflection back through the glazing.
  return { heat: (beam + diffuse + 0.6 * intercepted) * roofArea * transmittance * glazing.solar,
    daylight: (beam * 96 + diffuse * 130) * transmittance * glazing.visible,
    exterior: sky.horizontal };
}

function climateSensibleVent(area, wind, height, outside, inside) {
  // Area-based wind and stack exchange for an exposed opening. A conservative
  // effective pressure factor represents the lack of a resolved wind field.
  return AIR_HEAT_CAPACITY * area * 0.34 * Math.sqrt((0.30 * wind) ** 2 +
    0.12 * 2 * 9.81 * height * Math.abs(outside - inside) / Math.max(245, outside + 273.15));
}

function runClimateStudy(model, { day = 'cold', glass = 'triple' } = {}) {
  const envelope = climateEnvelope(model, day === 'cold'), weather = climateWeatherDay(day), glazing = CLIMATE_GLAZING[glass] ?? CLIMATE_GLAZING.triple,
    { floors, pitch, r, court, geometry, roofArea, deckArea, opaqueFraction, bearing, glazingArea, residualOpenArea, openingArea } = envelope,
    count = 2 * floors, dt = 3600 / CLIMATE_STEPS,
    roofU = glazing.u * (1 - opaqueFraction) + 0.22 * opaqueFraction,
    canalGlass = CLIMATE_GLAZING.double,
    top = count - 1, roofHeight = floors * pitch,
    tempering = day === 'cold' && envelope.atriumHeat === 'tempered',
    atriumHeater = geometry.map((zone, f) => 45 * Math.max(0, zone.ringArea-zone.area) + court * (!f ? 0.18 : 0.075) * 1000),
    capacities = [...geometry.map(q => q.area * 112000 + q.volume * AIR_HEAT_CAPACITY),
      ...geometry.map((q, f) => court * (f ? 26000 : 69000) +
        (court + q.ringArea - q.area) * pitch * AIR_HEAT_CAPACITY)];
  // The controlled and free-running cases share the same weather and solar inputs.
  const solar = Array.from({ length: 24 * CLIMATE_STEPS }, (_, step) => {
    const met = climateWeatherAt(weather, (step + 0.5) / CLIMATE_STEPS), roof = climateRoofSun(envelope, met, glazing),
      wall = geometry.map(q => q.glazedFaces.reduce((sum, face) => {
        const { beam, diffuse } = climateIncident(met, -Math.PI / 2 + bearing + face.angle, Math.PI / 2);
        return sum + face.area * (beam + diffuse) * 0.44;
      }, 0));
    return { ...met, roof, wall };
  });
  function dayTrace(conditioned) {
    let temperatures = Array(count).fill(day === 'hot' ? 23 : 19), hours = [];
    // Repeat the same day until its starting and ending temperatures nearly agree.
    for (let round = 0; round <= 14; round++) {
      const initial = [...temperatures];
      hours = [];
      for (const [step, met] of solar.entries()) {
        const at = (step + 0.5) / CLIMATE_STEPS, occupied = at >= 8 && at < 20,
          outside = met.temperature, moduleAir = day === 'hot' ? 26 : 20,
          capacity = capacities.map(cap => cap / dt), diagonal = [...capacity],
          rhs = capacity.map((cap, i) => cap * temperatures[i]), adjacent = Array.from({ length: count }, () => []);
        const connect = (i, j, ua) => {
          diagonal[i] += ua;
          diagonal[j] += ua;
          adjacent[i].push([j, ua]);
          adjacent[j].push([i, ua]);
        };
        const ambient = (i, ua, temperature) => {
          diagonal[i] += ua;
          rhs[i] += ua * temperature;
        };
        for (const [f, zone] of geometry.entries()) {
          const atrium = floors + f, air = temperatures[f], atriumAir = temperatures[atrium],
            airChange = 0.42 * AIR_HEAT_CAPACITY * zone.volume / 3600,
            shutters = zone.shutter * 0.58, walls = zone.opaque * 0.30;
          ambient(f, walls, outside + met.roof.exterior * 0.012);
          ambient(f, shutters + zone.glazed * 1.7 + airChange +
            climateSensibleVent(zone.open, met.wind, pitch, outside, air), outside);
          ambient(f, zone.module * 0.85, moduleAir);
          rhs[f] += zone.area * (occupied ? 8 : 2) + met.wall[f];
          ambient(atrium, AIR_HEAT_CAPACITY * court * pitch * 0.24 / 3600, outside);
          const openPerimeter = zone.edge * r * TAU;
          connect(f, atrium, AIR_HEAT_CAPACITY * openPerimeter * pitch * 0.0045 *
            (1 + 0.15 * Math.sqrt(Math.abs(air - atriumAir))) + (1 - zone.edge) * r * TAU * pitch * 0.42);
          if (f) {
            connect(f - 1, f, zone.area * 0.32);
            connect(atrium - 1, atrium, AIR_HEAT_CAPACITY * court * pitch * 1.7 / 3600);
          }
          if (f === 0) {
            ambient(f, zone.area * 0.30, CLIMATE_GROUND_TEMPERATURE);
            ambient(atrium, Math.max(0, court - Math.min(court * 0.9, openingArea)) * 0.32, CLIMATE_GROUND_TEMPERATURE);
            ambient(atrium, glazingArea * canalGlass.u +
              climateSensibleVent(residualOpenArea, met.wind, roofHeight, outside, atriumAir), outside);
            rhs[atrium] += met.roof.heat * 0.38;
            if (glazingArea > 0 && envelope.canalOrientation != null) {
              const sun = climateIncident(met, envelope.canalOrientation, Math.PI / 3);
              rhs[atrium] += (sun.beam + sun.diffuse) * glazingArea * canalGlass.solar;
            }
          }
          if (f === floors - 1) {
            ambient(f, zone.area * 0.22, outside + met.roof.exterior * 0.036);
            ambient(atrium, roofU * roofArea + deckArea * 0.30, outside);
            rhs[atrium] += met.roof.heat * 0.40;
          }
          rhs[atrium] += met.roof.heat * 0.22 / floors + (occupied ? 1.0 : 0.3) * court / floors;
        }
        // Enclosed rooms use ideal heating and cooling. Limited winter heat
        // in the atrium aims for a lower air temperature of 8 °C.
        const next = [...temperatures];
        const equation = i => rhs[i] + adjacent[i].reduce((sum, [j, ua]) => sum + next[j] * ua, 0);
        for (let sweep = 0; sweep < 30; sweep++) {
          let error = 0;
          for (let i = 0; i < count; i++) {
            const steady = equation(i) / diagonal[i],
              value = !conditioned ? steady : i < floors ? clamp(steady, CLIMATE_HEAT_SETPOINT, CLIMATE_COOL_SETPOINT) :
                tempering ? Math.min(Math.max(steady, CLIMATE_ATRIUM_MINIMUM_AIR), steady + atriumHeater[i-floors] / diagonal[i]) : steady;
            error = Math.max(error, Math.abs(next[i] - value));
            next[i] = value;
          }
          if (error < 1e-5) break;
        }
        temperatures = next;
        const loads = Array.from({ length: floors }, (_, i) => conditioned ? (diagonal[i] * next[i] - equation(i)) / 1000 : 0),
          zoneHours = geometry.map((zone, f) => {
            // The displayed comfort estimate combines air and nearby surface temperatures.
            const atriumAir = next[floors + f], coreAir = next[f],
              skyFactor = Math.max(0.15, r ** 2 / (r ** 2 + ((floors - f - 0.5) * pitch) ** 2)),
              roofRadiant = roofU * 0.13 * (outside - atriumAir),
              glazingRadiant = 1.7 * 0.13 * (outside - coreAir),
              atriumRadiant = atriumAir + roofRadiant * skyFactor + (coreAir - atriumAir) * 0.17,
              radiant = coreAir + glazingRadiant * Math.min(0.45, zone.glazed / zone.area) + (atriumAir - coreAir) * zone.edge * 0.27;
            return { core: (coreAir + radiant) / 2, atrium: (atriumAir + atriumRadiant) / 2,
              atriumAir, coreAir, lux: met.roof.daylight * skyFactor * 0.68,
              heat: Math.max(0, loads[f]), cool: Math.max(0, -loads[f]),
              atriumHeat: conditioned && tempering ? Math.max(0, (diagonal[floors+f] * atriumAir - equation(floors+f)) / 1000) : 0 };
          });
        hours.push(zoneHours);
      }
      if (round >= 3 && Math.max(...temperatures.map((value, i) => Math.abs(value - initial[i]))) < 0.035) break;
    }
    return Array.from({ length: 24 }, (_, h) => {
      const steps = hours.slice(h * CLIMATE_STEPS, (h + 1) * CLIMATE_STEPS),
        sample = steps[CLIMATE_STEPS / 2 - 1], midpoint = climateWeatherAt(weather, h + 0.5),
        roofSolar = climateRoofSun(envelope, midpoint, glazing).heat / 1000,
        zones = sample.map((zone, f) => ({ ...zone,
          lux: (zone.lux + steps[CLIMATE_STEPS / 2][f].lux) / 2,
          heat: steps.reduce((sum, hourStep) => sum + hourStep[f].heat, 0) / CLIMATE_STEPS,
          cool: steps.reduce((sum, hourStep) => sum + hourStep[f].cool, 0) / CLIMATE_STEPS,
          atriumHeat: steps.reduce((sum, hourStep) => sum + hourStep[f].atriumHeat, 0) / CLIMATE_STEPS }));
      return { outside: midpoint.temperature, roofSolar, zones };
    });
  }
  return { envelope, weather, roofU, free: dayTrace(false), controlled: dayTrace(true) };
}

const CLIMATE_STUDY_KEY = 'poly-nation-climate-v1';
function readClimateSelection(saved) {
  return { day: saved?.day === 'hot' ? 'hot' : 'cold',
    glass: saved?.glass === 'double' ? 'double' : 'triple',
    floor: Number.isInteger(saved?.floor) ? clamp(saved.floor, 0, 9) : 0,
    hour: Number.isInteger(saved?.hour) ? clamp(saved.hour, 0, 23) : 13 };
}

const climateSelection = (() => {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(CLIMATE_STUDY_KEY));
  } catch {
    // A new study still works with storage disabled.
  }
  return readClimateSelection(saved);
})();

function climateStudySun() {
  const day = CLIMATE_DAYS[climateSelection.day] ?? CLIMATE_DAYS.cold;
  return climateSun(day.dayOfYear, climateSelection.hour + 0.5);
}

function climateFinStamp(model) {
  return ['shade', 'tracking'].includes(model.atriumEnvelope?.finMode) ? climateSelection.day + ':' + climateSelection.hour : null;
}

const climateTemp = value => value.toFixed(1).replace('-', '−') + ' °C';
const climateQuantity = value => Math.round(value).toLocaleString('en-CA');
const climateClock = hour => String(hour).padStart(2, '0') + ':30';
const climateLevel = f => f ? 'Level ' + (f + 1) : 'Ground';
const climateSum = (zones, field) => zones.reduce((sum, zone) => sum + zone[field], 0);
const CLIMATE_SERIES = [
  { key: 'outdoor', name: 'Outdoor air', color: '#475963', dash: '5 5' },
  { key: 'core', name: 'Core with HVAC', color: '#406a50' },
  { key: 'free', name: 'Core without HVAC', color: '#b65437', dash: '6 4' },
  { key: 'atrium', name: 'Feels like beside the atrium', color: '#3c72a1' }
];

function climateInterpretation(result, hour, floor) {
  const { envelope, controlled, free } = result, row = controlled[hour], zone = row.zones[floor],
    formatFloors = floors => new Intl.ListFormat('en-CA', { style: 'long', type: 'conjunction' }).format(floors.map(climateLevel)),
    cold = row.zones.flatMap((reading, f) => reading.atrium < 16 ? [f] : []),
    hot = row.zones.flatMap((reading, f) => reading.atrium > 29 ? [f] : []),
    isCold = zone.atrium < 20, isHot = zone.atrium > 26,
    affected = (cold.length ? ` At this hour, the model shows below 16 °C beside the atrium on ${formatFloors(cold)}.` : '') +
      (hot.length ? ` It shows above 29 °C beside the atrium on ${formatFloors(hot)}.` : ''),
    note = isCold ? (zone.atrium < 16 ? 'This would feel cold for sitting or waiting. A short walk through is a different use.' :
      'This would feel cool for sitting or standing still.') :
      isHot ? (zone.atrium > 29 ? 'This would feel hot for lingering, particularly under direct sun.' : 'This would feel warm for lingering.') :
        'This is within the study’s 20–26 °C comfort reference.',
    noHVAC = free[hour].zones[floor].core,
    difference = zone.core - noHVAC, activity = difference > 0 ? 'heating' : 'cooling',
    controls = Math.abs(difference) >= 2
      ? `Without heating or cooling, the core is estimated at ${climateTemp(noHVAC)} here. Its comfort depends on ${activity} in this scenario.`
      : `The core feels close to the unconditioned case at this hour. Without heating or cooling, it is estimated at ${climateTemp(noHVAC)}.`,
    peakHeat = Math.max(...controlled.map(item => climateSum(item.zones, 'heat'))),
    peakCool = Math.max(...controlled.map(item => climateSum(item.zones, 'cool'))),
    atriumHeat = climateSum(row.zones, 'atriumHeat'), lowAtriumAir = Math.min(...row.zones.map(reading => reading.atriumAir)),
    demand = peakHeat >= peakCool ? peakHeat : peakCool, usage = peakHeat >= peakCool ? 'heating' : 'cooling',
    area = envelope.geometry.reduce((sum, item) => sum + item.area, 0),
    alternateRow = result.canalComparison?.controlled[hour],
    alternative = alternateRow && alternateRow.zones[floor],
    alternateOpen = result.canalComparison?.envelope.residualOpenArea > 0.5,
    change = alternative ? alternative.atrium - zone.atrium : 0,
    heatingChange = alternateRow ? climateSum(alternateRow.zones, 'heat') - climateSum(row.zones, 'heat') : 0,
    coolingChange = alternateRow ? climateSum(alternateRow.zones, 'cool') - climateSum(row.zones, 'cool') : 0,
    largerChange = Math.abs(heatingChange) >= Math.abs(coolingChange) ? heatingChange : coolingChange,
    loadKind = Math.abs(heatingChange) >= Math.abs(coolingChange) ? 'heating' : 'cooling',
    canalComparison = alternative ? ` ${alternateOpen ? 'Opening' : 'Sealing'} the canal in the comparison run ` +
      (Math.abs(change) < 0.3 ? 'makes little difference to this spot at this hour.' :
        `makes this floor’s atrium edge feel about ${Math.abs(change).toFixed(1)} °C ${change > 0 ? 'warmer' : 'cooler'}.`) +
      (Math.abs(largerChange) >= 1 ? ` The core needs about ${climateQuantity(Math.abs(largerChange))} kW ${largerChange > 0 ? 'more' : 'less'} ${loadKind} at this hour.` : '') : '';
  return [
    ['Beside the atrium', `${climateLevel(floor)} feels like ${climateTemp(zone.atrium)}. ${note}${affected}` +
      (result.weather.date === CLIMATE_DAYS.cold.date && envelope.atriumHeat === 'tempered' ?
        ` Background heat aims for 8 °C air in this semi-outdoor space. ${atriumHeat > 0.5 ? `It uses about ${climateQuantity(atriumHeat)} kW at this hour.` :
          'It is idle at this hour.'}${lowAtriumAir < CLIMATE_ATRIUM_MINIMUM_AIR - 0.3 ? ` The coldest modeled floor only reaches ${climateTemp(lowAtriumAir)} air.` : ''}` : '')],
    ['Inside the core', controls],
    ['Canal and energy', (envelope.residualOpenArea > 0.5 ? `About ${climateQuantity(envelope.residualOpenArea)} m² is open to canal air. That gives outdoor air a direct route into the atrium. ` :
      envelope.glazingArea > 0.5 ? 'Glazing closes the modeled canal opening to direct outdoor air. ' : '') +
      (demand < 0.5 ? 'The core needs very little modeled heating or cooling on this study day.' :
        `Peak ${usage} for the core is ${climateQuantity(demand)} kW, or ${climateQuantity(demand * 1000 / area)} W per m² of core floor area.`) +
      canalComparison]
  ].map(([title, text]) => `<p><strong>${title}</strong> ${text}</p>`).join('');
}

// Keep privately owned module output separate from the shared mast and gantry supply.
// Orientation and simple shading factors give a concept estimate at the selected hour.
function climatePhotovoltaics(model, assignments, seed) {
  const bearing = model.sitePlan?.angle ?? model.siteGeometry?.angle ?? 0,
    occupied = model.slots.filter(slot => !slot.blocked && (slot.p !== EMPTY || slot.use === 'retail')),
    highest = new Map(), modules = [], mast = [], gantry = [];
  for (const slot of occupied) highest.set(slot.j, Math.max(highest.get(slot.j) ?? 0, slot.f));
  if (assignments.moduleDesign?.enabled && assignments.moduleDesign.solar !== false) for (const slot of occupied) {
    const { solar } = moduleMaterialSelection(model, slot, assignments, seed),
      overhang = highest.get(slot.j) > slot.f ? 0.32 : 1,
      north = Math.sin(slot.angle+bearing) > 0.25;
    for (const panel of solar) modules.push({ ...panel, factor: overhang * (north ? 0.73 : 1), north });
  }
  if (model.solarMast) for (const { angle, width } of mastSolarLayout(model.feature.ride))
    mast.push({ azimuth: angle + bearing - Math.PI / 2, tilt: Math.PI / 2, area: width*1.54, factor: 0.87 });
  const area = gantrySolarStations(model.crane).length * 2 * 1.2 * 1.31;
  if (area) gantry.push({ azimuth: 0, tilt: 0, area, factor: 0.96 });
  const output = (panels, met) => panels.reduce((watts, panel) => {
    const { beam, diffuse } = climateIncident(met, panel.azimuth, panel.tilt);
    return watts + (beam + diffuse) * panel.area * panel.factor * 0.20 * 0.86;
  }, 0) / 1000;
  return { modules, mast, gantry, output };
}

function climateChart(result, floor, hour) {
  const series = {
    outdoor: result.controlled.map(row => row.outside),
    core: result.controlled.map(row => row.zones[floor].core),
    free: result.free.map(row => row.zones[floor].core),
    atrium: result.controlled.map(row => row.zones[floor].atrium)
  };
  const values = [20, 26, ...Object.values(series).flat()],
    min = Math.min(...values), max = Math.max(...values), tick = max - min > 48 ? 15 : max - min > 28 ? 10 : 5,
    low = Math.floor((min - 1) / tick) * tick, high = Math.ceil((max + 1) / tick) * tick,
    box = { left: 55, right: 792, top: 18, bottom: 262 },
    x = t => box.left + t / 24 * (box.right - box.left),
    y = value => box.bottom - (value - low) / (high - low) * (box.bottom - box.top),
    grid = [], markers = [], paths = [];
  for (let value = low; value <= high; value += tick)
    grid.push(`<path d="M${box.left} ${y(value)}H${box.right}" class="climate-grid"/><text x="${box.left - 10}" y="${y(value) + 4}" text-anchor="end">${value}</text>`);
  for (let t = 0; t <= 24; t += 4)
    grid.push(`<text x="${x(t)}" y="${box.bottom + 25}" text-anchor="middle">${String(t).padStart(2, '0')}:00</text>`);
  for (const { key, color, dash } of CLIMATE_SERIES) {
    const points = series[key].map((value, t) => `${x(t + 0.5).toFixed(2)},${y(value).toFixed(2)}`).join(' ');
    paths.push(`<polyline points="${points}" stroke="${color}" ${dash ? `stroke-dasharray="${dash}"` : ''} fill="none" stroke-width="2.5" stroke-linejoin="round"/>`);
    markers.push(`<circle cx="${x(hour + 0.5)}" cy="${y(series[key][hour])}" r="4" fill="${color}" stroke="#fffefa" stroke-width="1.4"/>`);
  }
  return `<title>${climateLevel(floor)} temperatures by local hour in MST</title>
    <rect x="${box.left}" width="${box.right - box.left}" y="${y(26)}" height="${y(20) - y(26)}" fill="#e6ede1"/>
    ${grid.join('')}<text x="8" y="19">°C</text>
    <path d="M${x(hour + 0.5)} ${box.top}V${box.bottom}" class="climate-cursor"/>
    ${paths.join('')}${markers.join('')}`;
}

function climateTemperatureColor(value) {
  const t = clamp((value + 24) / 57, 0, 1), stops = [[107, 158, 196], [236, 234, 197], [210, 118, 74]],
    i = t < 0.5 ? 0 : 1, k = t * 2 - i;
  return 'rgb(' + stops[i].map((v, channel) => Math.round(v + (stops[i + 1][channel] - v) * k)).join(',') + ')';
}

function climateDiagramContext(placed) {
  const site = placed.sitePlan, section = site?.rows?.reduce((a, b) =>
    Math.abs(a.offset) <= Math.abs(b.offset) ? a : b),
    azimuth = site && section ? section.angle - site.angle : placed.lobby.angle,
    water = site ? [...(site.surface?.existing ?? []), ...(site.surface?.proposed ?? [])].filter(poly =>
      Math.max(...poly.map(p => p[0])) >= site.position[0] - placed.R && Math.min(...poly.map(p => p[0])) <= site.position[0] + placed.R &&
      Math.max(...poly.map(p => p[1])) >= site.position[1] - placed.R && Math.min(...poly.map(p => p[1])) <= site.position[1] + placed.R) : [];
  const extent = placed.R + MODULE.depth, scale = 143 / extent;
  return { placed, site, section, azimuth, scale, water };
}

function climateDiagrams(result, context, row, floor, sun, hour) {
  const { placed, site, section, azimuth, scale, water } = context,
    { envelope } = result, { r, R, pitch } = envelope, value = row.zones[floor],
    planPoint = (x, z) => [210 + scale * x, 148 + scale * z],
    px = (dist, angle) => planPoint(dist * Math.cos(angle), dist * Math.sin(angle)),
    points = list => list.map(p => p.map(v => v.toFixed(1)).join(',')).join(' '),
    coreInk = climateTemperatureColor(value.core), atriumInk = climateTemperatureColor(value.atrium),
    sunAngle = sun.azimuth + Math.PI / 2 - envelope.bearing,
    [[sx, sy], [ex, ey]] = [px(R + 9, sunAngle), px(R - 7, sunAngle)],
    [[a, b], [c, d]] = [px(R + 6, azimuth), px(-R - 6, azimuth)],
    north = Math.PI / 2 - envelope.bearing,
    modules = placed.slots.filter(slot => slot.f === floor && !slot.blocked && dockInUse(slot)).map(slot => {
      const corners = siteModuleFootprint(placed, slot, [0, 0], 0).corners;
      return `<polygon points="${points(corners.map(([x,z]) => planPoint(x,z)))}" fill="#dbe0d5" stroke="#627568"/>`;
    }).join(''),
    waterFill = water.map(poly => {
      const cos = Math.cos(site.angle), sin = Math.sin(site.angle), [ox, oz] = site.position;
      return `<polygon points="${points(poly.map(([x,z]) => planPoint((x-ox)*cos+(z-oz)*sin, (z-oz)*cos-(x-ox)*sin)))}"/>`;
    }).join('');
  $('climatePlan').innerHTML = `
    <title>${climateLevel(floor)} · ${climateClock(hour)} MST</title>
    <defs><clipPath id="climateMapClip"><rect x="16" y="14" width="388" height="263" rx="5"/></clipPath>
    <marker id="climatePlanArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0l7 3.5-7 3.5Z" fill="#9b5b22"/></marker></defs>
    <g clip-path="url(#climateMapClip)">
    <rect x="16" y="14" width="388" height="263" fill="#f0eee6"/>
    <g fill="#87b3bf" opacity=".64">${waterFill}</g>
    ${modules}
    <circle cx="210" cy="148" r="${R * scale}" fill="${coreInk}" stroke="#425349" stroke-width="1.4"/>
    <circle cx="210" cy="148" r="${r * scale}" fill="${atriumInk}" stroke="#425349" stroke-width="1.2"/>
    <path d="M${a} ${b}L${c} ${d}" stroke="#455b57" stroke-width="1.3" stroke-dasharray="4 4"/>
    ${[[a,b],[c,d]].map(([x,y])=>`<text x="${x}" y="${y-5}" text-anchor="middle" font-weight="700" paint-order="stroke" stroke="#fffefa" stroke-width="4">A</text>`).join('')}
    ${sun.altitude > 0 ? `<path d="M${sx} ${sy}L${ex} ${ey}" stroke="#9b5b22" stroke-width="2.6" marker-end="url(#climatePlanArrow)"/>` : ''}
    </g>
    <path d="M37 37l${13 * Math.cos(north)} ${13 * Math.sin(north)}" stroke="#263e39" stroke-width="2"/>
    <text x="${37 + 18 * Math.cos(north)}" y="${41 + 18 * Math.sin(north)}" text-anchor="middle">N</text>
    <rect x="131" y="126" width="158" height="46" fill="#fffefa" opacity=".94" rx="4"/>
    <text x="210" y="144" text-anchor="middle">Atrium edge ${climateTemp(value.atrium)}</text>
    <text x="210" y="161" text-anchor="middle">${climateQuantity(value.lux)} lx</text>
    <text x="210" y="263" text-anchor="middle" paint-order="stroke" stroke="#fffefa" stroke-width="4">Core ${climateTemp(value.core)}</text>`;

  const x = pos => 225 + 160 * pos / R, roofY = envelope.floors * pitch,
    step = Math.min(8.1, 151 / roofY), y = level => 228 - step * level,
    roofRise = Math.max(0.8, Math.tan(envelope.slope) * (r - Math.sqrt(envelope.deckArea / Math.PI))),
    roofInner = Math.min(r * 0.91, Math.sqrt(envelope.deckArea / Math.PI)),
    floorBands = row.zones.map((zone, f) => {
      const upper = y((f + 1) * pitch), lower = y(f * pitch), h = lower - upper,
        stroke = floor === f ? '#304940' : '#819087', core = climateTemperatureColor(zone.core);
      return `<g data-level="${f}" stroke="${stroke}" stroke-width="${floor === f ? 1.6 : 0.7}">
        <title>${climateLevel(f)} · ${climateTemp(zone.core)} core · ${climateTemp(zone.atrium)} atrium edge</title>
        <rect x="${x(-R)}" y="${upper}" width="${x(-r)-x(-R)}" height="${h}" fill="${core}"/>
        <rect x="${x(-r)}" y="${upper}" width="${x(r)-x(-r)}" height="${h}" fill="${climateTemperatureColor(zone.atrium)}" fill-opacity=".69" stroke="none"/>
        <rect x="${x(r)}" y="${upper}" width="${x(R)-x(r)}" height="${h}" fill="${core}"/>
        </g>`;
    }).join(''),
    roof = (side, i) => {
      const u = i / 16, v = (i + 1) / 16, shaded = Math.floor(v * 16 * envelope.opaqueFraction) > Math.floor(u * 16 * envelope.opaqueFraction);
      return `<path d="M${x(side * (r + (roofInner-r)*u))} ${y(roofY + roofRise*u)}L${x(side * (r + (roofInner-r)*v))} ${y(roofY + roofRise*v)}"
        stroke="${shaded ? '#4c665f' : '#72a7ae'}" stroke-width="4"/>`;
    },
    waterLevel = site ? Math.min(0, site.water.level - site.floor) : 0,
    hasOpening = envelope.openingArea > 0 && site,
    channel = hasOpening && section ? site.water.spans(section.at, -R, R).sort((a,b) => b[1]-b[0]-a[1]+a[0])[0] : null,
    opening = channel,
    side = Math.sign(Math.cos(sunAngle - azimuth)) || 1, direction = Math.max(0.25, Math.abs(Math.cos(sunAngle - azimuth))),
    arrowSpan = 46 * Math.cos(Math.max(0, sun.altitude)) * direction, arrowRise = 46 * Math.sin(Math.max(0, sun.altitude)),
    cutX = x(side * r * 0.65), cutY = y(roofY + 0.55 * roofRise) - 4;
  $('climateSection').innerHTML = `
    <title>Atrium section A–A · ${climateClock(hour)} MST</title>
    <defs><marker id="climateSectionArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0l7 3.5-7 3.5Z" fill="#9b5b22"/></marker></defs>
    <rect x="22" y="224" width="406" height="42" fill="#e7e5d9"/>
    ${floorBands}
    ${[-1,1].flatMap(s => Array.from({length:16}, (_,i) => roof(s,i))).join('')}
    <path d="M${x(-roofInner)} ${y(roofY+roofRise)}H${x(roofInner)}" stroke="#4c665f" stroke-width="4"/>
    <path d="M${x(-r)} ${y(roofY)}H${x(-R)}M${x(r)} ${y(roofY)}H${x(R)}" stroke="#4c665f" stroke-width="4"/>
    ${opening ? `<rect x="${x(opening[0])}" y="${y(waterLevel)}" width="${x(opening[1])-x(opening[0])}" height="14" fill="#7db1bd"/>
      <path d="M${x(opening[0])} ${y(waterLevel)}V228M${x(opening[1])} ${y(waterLevel)}V228" stroke="#526f6a"/>
      ${site.canalAtrium.floorGlass && envelope.glazingArea > 0 ?
        `<path data-canal-envelope="glazed" d="M${x(opening[0])} 228H${x(opening[1])}" stroke="#368897" stroke-width="2.4"/>` : ''}
      ` : ''}
    ${sun.altitude > 0 ? `<path d="M${cutX+side*arrowSpan} ${cutY-arrowRise}L${cutX} ${cutY}" stroke="#9b5b22" stroke-width="2.3" marker-end="url(#climateSectionArrow)"/>` : ''}
    <text x="225" y="18" text-anchor="middle">A–A · Canopy ${climateQuantity(envelope.opaqueFraction * 100)}% insulated · ${result.roofU.toFixed(2)} W/(m²·K)</text>
    <text x="225" y="284" text-anchor="middle">${hasOpening ? climateQuantity(envelope.residualOpenArea) + ' m² open air · ' +
      climateQuantity(envelope.glazingArea) + ' m² canal glazing in the model' : 'Ground floor · no canal exposure at the atrium'}</text>`;
  const light = sun.altitude > 0 ?
    `Sun ${Math.round(sun.altitude * 180 / Math.PI)}° above the horizon · ${climateQuantity(row.roofSolar)} kW through the canopy` : 'Sun below the horizon';
  $('climateTemperatureKey').innerHTML = [-24, 4.5, 33].map(temperature =>
    `<li><i class="dot" style="background-color:${climateTemperatureColor(temperature)}"></i>${climateQuantity(temperature)} °C</li>`).join('');
  $('climateDiagramNote').textContent = `${light}. The dashed line on the plan locates section A–A. Broad colour bands show the estimated zone temperatures. The segmented roof line distinguishes insulation from glazing.${hasOpening && !opening ? ' The canal opening lies outside this cut.' : ''}`;
}

const climateWorkspace = (() => {
  const phase = $('climatePhase'), dayControl = $('climateDay'), glassControl = $('climateGlass'),
    floorControl = $('climateFloor'), hourControl = $('climateHour'), options = [
      ['climateOpaque', 'atriumOpaquePct'],
      ['climateFins', 'atriumFinMode'],
      ['climateDocks', 'dockSeal'],
      ['climateCanal', 'canalAtriumSeal'],
      ['climateAtriumHeat', 'atriumHeat']
    ];
  let result, diagrams, solarPanels;

  function saveSelection() {
    try {
      localStorage.setItem(CLIMATE_STUDY_KEY, JSON.stringify(climateSelection));
    } catch {
      // Controls are available when storage is disabled.
    }
  }

  // Scrubbing the hour selects from the cached day and updates the linked diagrams.
  function showHour() {
    if (phase.hidden || !result) return;
    const { floor, hour } = climateSelection, row = result.controlled[hour], zone = row.zones[floor],
      sun = climateStudySun(), altitude = sun.altitude * 180 / Math.PI,
      heat = result.controlled.map(entry => climateSum(entry.zones, 'heat')),
      cool = result.controlled.map(entry => climateSum(entry.zones, 'cool')),
      tempering = result.controlled.map(entry => climateSum(entry.zones, 'atriumHeat')),
      met = climateWeatherAt(result.weather, hour + 0.5),
      commonPV = solarPanels.output([...solarPanels.mast, ...solarPanels.gantry], met),
      modulePV = solarPanels.output(solarPanels.modules, met);
    $('climateTime').textContent = climateClock(hour) + ' MST';
    hourControl.setAttribute('aria-valuetext', climateClock(hour) + ' MST');
    $('climateMetrics').innerHTML = [
      ['Outdoor air', climateTemp(row.outside), altitude > 0 ? 'Sun ' + altitude.toFixed(0) + '° above horizon' : 'Sun below horizon'],
      ['Feels like in the core', climateTemp(zone.core), 'With ideal heating and cooling'],
      ['Feels like beside the atrium', climateTemp(zone.atrium), 'Open circulation on this floor'],
      ['Atrium daylight', climateQuantity(zone.lux) + ' lx', climateQuantity(row.roofSolar) + ' kW solar through roof']
    ].map(([label, value, note]) => `<div><dt>${label}</dt><dd>${value}</dd><small>${note}</small></div>`).join('');
    $('climateChart').innerHTML = climateChart(result, floor, hour);
    climateDiagrams(result, diagrams, row, floor, sun, hour);
    $('climateInterpretation').innerHTML = climateInterpretation(result, hour, floor);
    $('climateLoads').innerHTML = [
      ['Core heating', heat], ['Core cooling', cool], ['Atrium background heat', tempering]
    ].map(([label, data]) => `<div><strong>${label}</strong><span>${climateQuantity(Math.max(...data))} kW peak · ${climateQuantity(data.reduce((sum, value) => sum + value, 0))} kWh over 24 h</span></div>`).join('');
    $('climateSolarStatus').textContent = solarPanels.modules.length || solarPanels.mast.length || solarPanels.gantry.length ?
      `Clear-sky solar at this hour · ${modulePV.toFixed(1)} kW from modules and ${commonPV.toFixed(1)} kW from the shared mast and gantry. ` +
      (solarPanels.modules.some(panel => panel.north) ? 'North-side panels receive diffuse light and lose more direct sun to the building. ' : '') +
      (tempering[hour] > 0.5 ? `Shared solar equals about ${Math.round(commonPV/tempering[hour]*100)}% of the atrium’s ${climateQuantity(tempering[hour])} kW heat demand if used directly for electric heat. ` : '') +
      'Module power stays with the individual unit. The estimate omits snow cover and storage.' :
      'Enable module, mast or gantry solar panels to compare their estimated output here.';
    $('climateFloorReadings').innerHTML = row.zones.map((value, f) => `<tr ${f === floor ? 'class="climate-selected"' : ''}>
      <th scope="row">${climateLevel(f)}</th><td>${climateTemp(value.coreAir)}</td><td>${climateTemp(value.core)}</td>
      <td>${climateTemp(value.atrium)}</td><td>${climateQuantity(value.lux)} lx</td></tr>`).join('');
  }

  function open(modelToStudy) {
    if (phase.hidden) return;
    const placed = modelToStudy.sitePlan ? modelToStudy : siteWorkspace.designModel(modelToStudy);
    result = runClimateStudy(placed, climateSelection);
    solarPanels = climatePhotovoltaics(placed, materialWorkspace.assignments(), state.seed);
    diagrams = climateDiagramContext(placed);
    const { envelope, weather, roofU } = result;
    const canal = placed.sitePlan?.canalAtrium;
    if (canal && envelope.openingArea > 0.5) {
      const open = envelope.residualOpenArea > 0.5, opening = envelope.openingArea,
        comparison = { ...canal, floorGlass: open, mode: open ? 'floor-glass' : 'open',
          residualOpenArea: open ? 0 : opening, glazingArea: open ? opening : 0 };
      result.canalComparison = runClimateStudy({ ...placed, sitePlan: { ...placed.sitePlan, canalAtrium: comparison } }, climateSelection);
    }
    climateSelection.floor = clamp(climateSelection.floor, 0, envelope.floors - 1);
    dayControl.value = climateSelection.day;
    glassControl.value = climateSelection.glass;
    floorControl.innerHTML = Array.from({ length: envelope.floors }, (_, f) => `<option value="${f}">${climateLevel(f)}</option>`).join('');
    floorControl.value = climateSelection.floor;
    hourControl.value = climateSelection.hour;
    for (const [id, key] of options) $(id).value = state[key];
    $('climateOpaqueValue').textContent = Math.round(envelope.opaqueFraction * 100) + '%';
    $('climateWeather').textContent = climateTemp(weather.low) + ' to ' + climateTemp(weather.high) + ' observed · clear-sky study';
    $('climateWeatherSource').href = weather.source;
    $('climateCanalStatus').textContent = envelope.openingArea > 0 ?
      climateQuantity(envelope.residualOpenArea) + ' m² open air · ' + climateQuantity(envelope.glazingArea) + ' m² glazed' +
        (canal?.reason ? '. ' + canal.reason : '') :
      envelope.placed ? 'No canal opening into the atrium at this placement.' :
        'Pick a site with a canal crossing to compare these settings.';
    $('climateLegend').innerHTML = CLIMATE_SERIES.map(({ name, color, dash }) =>
      `<span><i style="--series-color:${color};--series-line:${dash ? 'dashed' : 'solid'}"></i>${name}</span>`).join('') +
      '<span><i class="climate-band"></i>20–26 °C core air setpoints</span>';
    $('climateRoofU').textContent = 'Atrium canopy U-value ' + roofU.toFixed(2) + ' W/(m²·K)';
    showHour();
  }

  function refreshStudy() {
    if (phase.hidden) return;
    if (pending) update();
    else open(model);
  }

  for (const [id, key] of options) {
    $(id).addEventListener('change', ({ target }) => {
      const value = target.value;
      state[key] = key === 'atriumOpaquePct' ? Number(value) : value;
      scheduleUpdate();
    });
  }
  $('climateOpaque').addEventListener('input', event => {
    $('climateOpaqueValue').textContent = event.target.value + '%';
  });
  dayControl.addEventListener('change', () => {
    climateSelection.day = dayControl.value;
    saveSelection();
    if (climateFinStamp(model)) massingMeshDirty = true;
    refreshStudy();
  });
  glassControl.addEventListener('change', () => {
    climateSelection.glass = glassControl.value;
    saveSelection();
    refreshStudy();
  });
  floorControl.addEventListener('change', () => {
    climateSelection.floor = Number(floorControl.value);
    saveSelection();
    showHour();
  });
  hourControl.addEventListener('input', () => {
    climateSelection.hour = Number(hourControl.value);
    if (climateFinStamp(model)) massingMeshDirty = true;
    showHour();
  });
  hourControl.addEventListener('change', saveSelection);
  $('climateCsv').addEventListener('click', () => {
    if (!result) return;
    const rows = ['date,time_mst,level,outdoor_air_c,core_air_hvac_c,core_operative_hvac_c,core_operative_free_c,atrium_edge_operative_c,atrium_edge_lux,core_heating_kw,core_cooling_kw,roof_solar_kw,atrium_background_heat_kw'];
    const date = result.weather.date;
    for (const [h, row] of result.controlled.entries())
      for (const [f, entry] of row.zones.entries())
        rows.push([date, climateClock(h), f + 1, ...[row.outside, entry.coreAir, entry.core, result.free[h].zones[f].core,
          entry.atrium, entry.lux, entry.heat, entry.cool, row.roofSolar, entry.atriumHeat].map(value => value.toFixed(3))].join(','));
    downloadBlob(rows.join('\r\n') + '\r\n', 'text/csv;charset=utf-8', 'poly-nation-climate-' + date + '.csv');
  });
  document.addEventListener('west-village-change', refreshStudy);
  return { open,
    exportDesign: () => ({ ...climateSelection }),
    restoreDesign(saved) {
      Object.assign(climateSelection, readClimateSelection(saved));
      saveSelection();
    },
    close() {
      result = diagrams = solarPanels = null;
      for (const id of ['climateChart', 'climatePlan', 'climateSection']) $(id).replaceChildren();
    }
  };
})();
