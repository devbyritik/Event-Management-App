// Full-screen venue picker.
//  - Opens at the phone's CURRENT LOCATION (asks for permission), with a blue "you are here" dot.
//  - "Use my current location" button any time.
//  - Search by name: suggestions while typing; the keyboard's Search button (or "Search
//    everywhere") asks every search service + the phone's own address finder.
//  - Or drag the map so the pin sits on the venue.
//  - A chosen search result keeps ITS name (the map settling on it is not a drag).
//  - "Use my current location": if a registered organisation (or another well-known place such
//    as a college, hospital or stadium) is right there, its name is shown; otherwise the address.
//  - Registered organisations with a saved location are found by name or short name, first in the list.
// On the website the same logic is drawn as a window over the page (web/MapPicker.jsx).
// Returns { lat, lng, address, name } through onPick.
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Linking, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, Radius, Shadow } from '../constants/brand';
import { useAuth } from '../context/Authcontext';
import { appAlert } from '../lib/dialog';
import { useOrganizations } from '../lib/organizations';
import {
  DEFAULT_CENTER, formatCoords, getCurrentLocation, getLastKnownLocation, mapHtml, mapSource, metres,
  hasGeo, notablePlaceAt, orgMatchesPlace, orgPlace, reverseGeocode, searchOrgs, searchPlaces, searchPlacesEverywhere,
} from '../lib/places';
import WebView from './MapWebView';

const isWeb = Platform.OS === 'web';

function distanceLabel(from, to) {
  if (!from || !to) return '';
  const R = 6371;
  const dLat = ((to.lat - from.lat) * Math.PI) / 180;
  const dLng = ((to.lng - from.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((from.lat * Math.PI) / 180) * Math.cos((to.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(x));
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return km < 100 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

const LOC_MESSAGES = {
  denied: 'Location permission is off, so the map can’t start where you are. Search for the place or drag the map.',
  off: `${isWeb ? 'Location' : 'Your phone’s location (GPS)'} is turned off. Turn it on, or search for the place.`,
  unavailable: 'Couldn’t find your location right now. Search for the place or drag the map.',
};

// A pasted link or typed coordinates (lib/places.js gives these an id like "c28.4,77.0").
const isExactPoint = (p) => /^c-?\d/.test(p.id);

function PickerBody({ initial, title, onClose, onPick }) {
  const { user } = useAuth();
  const myOrgId = user?.orgId || '';
  const webRef = useRef(null);
  const ready = useRef(false);
  const started = useRef(false);
  const meRef = useRef(null);
  const start = initial ? { lat: initial.lat, lng: initial.lng, zoom: 17 } : DEFAULT_CENTER;
  const centerRef = useRef(start);
  const searchTimer = useRef(null);
  const searchAbort = useRef(null);
  const lookupTimer = useRef(null);
  const lookupAbort = useRef(null);
  const pinnedRef = useRef(null); // a place we put the pin on ourselves (search result / my location)
  const userChose = useRef(false); // the user picked something, so a late GPS fix must not move the pin
  const { orgs } = useOrganizations();
  const orgsRef = useRef([]);
  useEffect(() => { orgsRef.current = orgs; }, [orgs]);

  const [map, setMap] = useState(() => ({ key: 0, html: mapHtml({ ...start, mode: 'picker' }) }));
  const [mapStatus, setMapStatus] = useState('loading'); // loading | ok | offline
  const [me, setMe] = useState(null);
  const [locStatus, setLocStatus] = useState(initial ? 'idle' : 'locating'); // idle | locating | ok | denied | off | unavailable
  const [place, setPlace] = useState(initial
    ? { lat: initial.lat, lng: initial.lng, name: String(initial.address || '').split(',')[0] || 'Pinned location', detail: String(initial.address || '').split(',').slice(1).join(',').trim(), address: initial.address || '' }
    : null);
  const [lookingUp, setLookingUp] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchedAll, setSearchedAll] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => () => {
    clearTimeout(searchTimer.current);
    clearTimeout(lookupTimer.current);
    searchAbort.current?.abort();
    lookupAbort.current?.abort();
  }, []);

  const run = (js) => { if (ready.current) webRef.current?.injectJavaScript(`${js}; true;`); };
  const moveMap = (lat, lng, zoom = 17) => run(`window.setView && window.setView(${lat}, ${lng}, ${zoom})`);
  const showMeDot = (loc) => run(`window.showMe && window.showMe(${loc.lat}, ${loc.lng}, ${Number(loc.accuracy) || 0})`);

  // ---------- address of the point under the pin ----------
  const lookup = (lat, lng, delay = 450) => {
    clearTimeout(lookupTimer.current);
    lookupAbort.current?.abort();
    setLookingUp(true);
    lookupTimer.current = setTimeout(async () => {
      const ctrl = new AbortController();
      lookupAbort.current = ctrl;
      try {
        const p = await reverseGeocode(lat, lng, { signal: ctrl.signal });
        if (ctrl.signal.aborted || lookupAbort.current !== ctrl) return; // something else was chosen meanwhile
        const org = (orgsRef.current || []).find((o) => orgMatchesPlace(o.name, p));
        setPlace(org
          ? { ...p, lat, lng, name: org.name, source: 'org', org: { id: org.id, name: org.name }, address: [org.name, p.detail].filter(Boolean).join(', ') }
          : { ...p, lat, lng });
      } catch (e) {
        if (e?.name !== 'AbortError' && lookupAbort.current === ctrl) setPlace({ lat, lng, name: 'Pinned location', detail: formatCoords(lat, lng), address: formatCoords(lat, lng) });
      } finally {
        if (lookupAbort.current === ctrl) setLookingUp(false);
      }
    }, delay);
  };

  const showKnown = (knownPlace) => {
    clearTimeout(lookupTimer.current);
    lookupAbort.current?.abort();
    lookupAbort.current = null; // any lookup still running is now stale
    setLookingUp(false);
    pinnedRef.current = knownPlace;
    setPlace(knownPlace);
  };

  // Put the pin on a point we chose (search result / my location) and fill in its address.
  const pinAt = (lat, lng, zoom, knownPlace) => {
    centerRef.current = { lat, lng, zoom };
    pinnedRef.current = knownPlace ? { ...knownPlace, lat, lng } : null;
    moveMap(lat, lng, zoom);
    if (knownPlace) showKnown({ ...knownPlace, lat, lng });
    else lookup(lat, lng, 0);
  };

  // The phone's position: a registered organisation there → its name; else another well-known
  // place (college, hospital …) → its name; else the normal address.
  const pinMyLocation = (loc, zoom) => {
    centerRef.current = { lat: loc.lat, lng: loc.lng, zoom };
    pinnedRef.current = { lat: loc.lat, lng: loc.lng };
    moveMap(loc.lat, loc.lng, zoom);
    clearTimeout(lookupTimer.current);
    lookupAbort.current?.abort();
    const ctrl = new AbortController();
    lookupAbort.current = ctrl;
    setLookingUp(true);
    (async () => {
      try {
        const [notable, address] = await Promise.all([
          notablePlaceAt(loc.lat, loc.lng, { orgs: orgsRef.current, signal: ctrl.signal }).catch((e) => {
            if (e?.name === 'AbortError') throw e;
            return null;
          }),
          reverseGeocode(loc.lat, loc.lng, { signal: ctrl.signal }),
        ]);
        if (ctrl.signal.aborted || lookupAbort.current !== ctrl) return;
        let p = address;
        if (notable) {
          p = { ...notable, detail: notable.detail || address.address };
        } else {
          // The address itself may carry a registered organisation's name.
          const org = (orgsRef.current || []).find((o) => orgMatchesPlace(o.name, address));
          if (org) p = { ...address, name: org.name, source: 'org', org: { id: org.id, name: org.name } };
        }
        p = { ...p, lat: loc.lat, lng: loc.lng, address: [p.name, p.detail].filter(Boolean).join(', ') || p.address };
        showKnown(p);
      } catch (e) {
        if (e?.name === 'AbortError' || lookupAbort.current !== ctrl) return;
        showKnown({ lat: loc.lat, lng: loc.lng, name: 'Pinned location', detail: formatCoords(loc.lat, loc.lng), address: formatCoords(loc.lat, loc.lng) });
      } finally {
        if (lookupAbort.current === ctrl) setLookingUp(false);
      }
    })();
  };

  // ---------- my location ----------
  const goToMyLocation = async ({ auto = false } = {}) => {
    Keyboard.dismiss();
    if (!auto) userChose.current = false; // tapping the button is a choice too
    setLocStatus('locating');
    if (auto) {
      // Start near the user straight away if the phone already knows roughly where they are.
      const quick = await getLastKnownLocation();
      if (quick) {
        meRef.current = quick;
        setMe(quick);
        showMeDot(quick);
        if (!userChose.current) pinMyLocation(quick, 16);
      }
    }
    const res = await getCurrentLocation({ ask: true });
    if (res.status === 'ok') {
      meRef.current = res;
      setMe(res);
      showMeDot(res);
      setLocStatus('ok');
      // Opening the picker: don't jump away from a place the user already chose meanwhile.
      if (auto && userChose.current) return;
      // The quick guess was already this spot → keep its result instead of looking it up again.
      if (auto && pinnedRef.current && metres(pinnedRef.current, res) < 25) return;
      pinMyLocation(res, 17);
      return;
    }
    setLocStatus(meRef.current ? 'ok' : res.status);
    if (auto) return; // the banner explains it
    if (isWeb && res.status === 'denied') {
      appAlert('Allow location access', 'Location is blocked for this website. Allow it from the icon next to the web address, or search for the venue instead.', undefined, { type: 'warning' });
    } else if (res.status === 'denied') {
      appAlert('Allow location access', res.canAskAgain
        ? 'HeckFest needs your location to put the pin where you are.'
        : 'Location access is turned off for this app. Turn it on in Settings, or search for the venue instead.', res.canAskAgain ? undefined : [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings() },
      ], { type: 'warning' });
    } else if (res.status === 'off') {
      appAlert('Turn on location', 'Your phone’s location (GPS) is off. Turn it on from the quick settings, then tap “Use my current location” again.', undefined, { type: 'warning' });
    } else {
      appAlert('Location unavailable', 'Couldn’t get your location. Move to an open area or search for the venue instead.', undefined, { type: 'warning' });
    }
  };

  // ---------- search ----------
  const nearPoint = () => meRef.current || (centerRef.current.zoom >= 9 ? centerRef.current : null);

  const doSearch = (text, everywhere) => {
    clearTimeout(searchTimer.current);
    searchAbort.current?.abort();
    const ctrl = new AbortController();
    searchAbort.current = ctrl;
    const known = searchOrgs(text, orgsRef.current, myOrgId).length > 0;
    setSearching(true);
    setSearchError('');
    const fn = everywhere ? searchPlacesEverywhere : searchPlaces;
    fn(text, { near: nearPoint(), signal: ctrl.signal })
      .then((found) => {
        if (searchAbort.current !== ctrl) return;
        setResults(found);
        setSearchedAll(everywhere);
        // A pasted Google Maps link is one exact spot: pin it straight away.
        if (found.length === 1 && isExactPoint(found[0]) && /^https?:/i.test(text.trim())) { choose(found[0]); return; }
        if (!found.length && !known) {
          setSearchError(isWeb ? (everywhere ? 'No place found with that name. Try a shorter name with the city, or drag the map to the spot.' : 'No quick match.') : everywhere
            ? 'No place found with that name. Try a shorter name with the city (e.g. “DPG Gurugram”), drag the map to the spot, or paste a Google Maps link (in Google Maps: Share → Copy link).'
            : 'No quick match. Press Search on the keyboard to look everywhere.');
        }
      })
      .catch((e) => {
        if (e?.name === 'AbortError' || searchAbort.current !== ctrl) return;
        setResults([]);
        if (known) return;
        setSearchError(e?.message && /Google Maps link/.test(e.message)
          ? e.message
          : 'Search is not available right now. Check your internet connection and try again.');
      })
      .finally(() => { if (searchAbort.current === ctrl) setSearching(false); });
  };

  const onSearchChange = (text) => {
    setQuery(text);
    setSearchError('');
    setSearchedAll(false);
    clearTimeout(searchTimer.current);
    searchAbort.current?.abort();
    if (text.trim().length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    searchTimer.current = setTimeout(() => doSearch(text, false), 350);
  };

  const searchEverywhere = () => {
    if (query.trim().length < 2) return;
    Keyboard.dismiss();
    doSearch(query, true);
  };

  const clearSearch = () => {
    clearTimeout(searchTimer.current);
    searchAbort.current?.abort();
    setQuery('');
    setResults([]);
    setSearching(false);
    setSearchedAll(false);
    setSearchError('');
  };

  const choose = (p) => {
    Keyboard.dismiss();
    setResults([]);
    setSearchError('');
    setQuery(p.name);
    userChose.current = true;
    pinAt(p.lat, p.lng, 17, p);
    if (isExactPoint(p)) fillAddress(p);
  };

  // A pasted link or typed coordinates only give a point (and maybe a name): add the address.
  const fillAddress = async (p) => {
    const ctrl = new AbortController();
    lookupAbort.current = ctrl;
    setLookingUp(true);
    try {
      const a = await reverseGeocode(p.lat, p.lng, { signal: ctrl.signal });
      if (ctrl.signal.aborted || lookupAbort.current !== ctrl) return;
      const named = !['Coordinates', 'Google Maps place', 'Pinned location'].includes(p.name);
      showKnown(named ? { ...p, detail: a.address, address: [p.name, a.address].join(', ') } : { ...a, lat: p.lat, lng: p.lng });
      if (!named) setQuery((q) => (q === p.name ? a.name : q));
    } catch {
      // keep the coordinates
    } finally {
      if (lookupAbort.current === ctrl) setLookingUp(false);
    }
  };

  // ---------- map messages ----------
  const onMessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (msg.type === 'ready') {
      ready.current = true;
      if (meRef.current) showMeDot(meRef.current);
      if (!initial && !started.current) {
        started.current = true;
        goToMyLocation({ auto: true });
      }
    } else if (msg.type === 'tiles' || msg.type === 'online') {
      setMapStatus('ok');
    } else if (msg.type === 'offline') {
      setMapStatus('offline');
    } else if (msg.type === 'movestart') {
      if (msg.user) setLookingUp(true);
    } else if (msg.type === 'move') {
      centerRef.current = { lat: msg.lat, lng: msg.lng, zoom: msg.zoom };
      // Only a move made by the user's finger changes the place. Our own moves (search result,
      // my location) and resizes (keyboard closing) keep the chosen place and its name.
      if (!msg.user) return;
      // A pinch / tiny nudge that leaves the pin on the chosen place keeps its name too.
      if (pinnedRef.current && metres(pinnedRef.current, msg) < 12) { setLookingUp(false); return; }
      pinnedRef.current = null;
      userChose.current = true;
      lookup(msg.lat, msg.lng);
    }
  };

  // Rebuild the map (after a crash, or Retry when the page itself failed).
  const reloadMap = () => {
    ready.current = false;
    setMapStatus('loading');
    setMap((m) => ({ key: m.key + 1, html: mapHtml({ ...centerRef.current, zoom: Math.max(centerRef.current.zoom || 16, 5), mode: 'picker' }) }));
  };

  const retryMap = () => {
    setMapStatus('loading');
    if (ready.current) run('window.retryTiles && window.retryTiles()');
    else reloadMap();
  };

  const confirm = () => {
    if (!place) return;
    onPick({ lat: place.lat, lng: place.lng, name: place.name || '', address: place.address || formatCoords(place.lat, place.lng) });
  };

  const canConfirm = !!place && !lookingUp;
  const orgHits = useMemo(() => searchOrgs(query, orgs, myOrgId), [query, orgs, myOrgId]);
  const allResults = [...orgHits, ...results.filter((r) => !orgHits.some((o) => metres(o, r) < 60))];
  // The chosen place's name stays in the search box; its results must not open again.
  const chosen = !!place && query === place.name && !results.length && !searching && !searchError;

  const mapView = (
    <WebView
      key={map.key}
      ref={webRef}
      source={mapSource(map.html)}
      originWhitelist={['*']}
      onMessage={onMessage}
      javaScriptEnabled
      domStorageEnabled
      cacheEnabled
      setSupportMultipleWindows={false}
      overScrollMode="never"
      bounces={false}
      scrollEnabled={false}
      style={styles.map}
      containerStyle={styles.map}
      onError={() => setMapStatus('offline')}
      onRenderProcessGone={reloadMap}
      onContentProcessDidTerminate={reloadMap}
    />
  );

  if (isWeb) {
    const MapPicker = require('../web/MapPicker').default;
    const mine = orgs.find((o) => o.id === myOrgId && hasGeo(o));
    return (
      <MapPicker
        title={title} onClose={onClose} map={mapView} mapStatus={mapStatus} retryMap={retryMap}
        zoomBy={(n) => { const c = centerRef.current; moveMap(c.lat, c.lng, Math.min(19, Math.max(3, Math.round(c.zoom || 16) + n))); }}
        query={query} onSearch={(t) => (t ? onSearchChange(t) : clearSearch())} submitSearch={searchEverywhere}
        results={chosen ? [] : allResults} suggestions={mine ? [orgPlace(mine, myOrgId)] : []}
        searching={searching} searchedAll={searchedAll} searchError={searchError}
        choose={choose} awayOf={(p) => (me ? distanceLabel(me, p) : '')}
        place={place} detail={place ? place.detail || formatCoords(place.lat, place.lng) : ''} lookingUp={lookingUp}
        locating={locStatus === 'locating'} locMessage={place ? '' : LOC_MESSAGES[locStatus] || ''} myLocation={() => goToMyLocation()}
        confirm={confirm} canConfirm={canConfirm}
      />
    );
  }

  const showResults = (allResults.length > 0 && !chosen) || !!searchError || (searching && query.trim().length >= 2);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close">
          <Ionicons name="arrow-back" size={22} color={Brand.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{title}</Text>
      </View>

      <View style={styles.mapWrap}>
        {mapView}

        {mapStatus === 'loading' ? (
          <View style={styles.mapLoading} pointerEvents="none">
            <ActivityIndicator color={Brand.primary} />
            <Text style={styles.mapLoadingText}>Loading map…</Text>
          </View>
        ) : null}

        {mapStatus === 'offline' ? (
          <View style={styles.mapOffline}>
            <Ionicons name="cloud-offline-outline" size={28} color={Brand.error} />
            <Text style={styles.mapOfflineTitle}>Can’t load the map</Text>
            <Text style={styles.mapOfflineText}>Check your internet connection. You can still search for the venue above.</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={retryMap}>
              <Ionicons name="refresh" size={16} color="#fff" />
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Search box + results, floating over the map */}
        <View style={styles.searchArea}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={Brand.textSubtle} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search a place or paste a Google Maps link"
              placeholderTextColor={Brand.placeholder}
              value={query}
              onChangeText={onSearchChange}
              onSubmitEditing={searchEverywhere}
              returnKeyType="search"
              autoCorrect={false}
              selectionColor={Brand.primary}
            />
            {searching ? <ActivityIndicator size="small" color={Brand.primary} /> : query ? (
              <TouchableOpacity onPress={clearSearch} hitSlop={10} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={Brand.placeholder} />
              </TouchableOpacity>
            ) : null}
          </View>

          {showResults ? (
            <View style={styles.results}>
              {allResults.some((r) => r.similar) && !allResults.some((r) => !r.similar && r.source !== 'phone') ? (
                <Text style={styles.similarNote}>No exact match for “{query.trim()}”. These have a similar name, so check the pin and drag the map if needed. For an exact point, paste a Google Maps link.</Text>
              ) : null}
              {allResults.length ? (
                <FlatList
                  data={allResults}
                  keyExtractor={(p) => p.id}
                  keyboardShouldPersistTaps="handled"
                  style={{ maxHeight: 290 }}
                  renderItem={({ item }) => (
                    <TouchableOpacity style={styles.resultRow} onPress={() => choose(item)}>
                      <View style={styles.resultIcon}><Ionicons name={item.source === 'org' ? 'business' : 'location'} size={16} color={Brand.primary} /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.resultName} numberOfLines={1}>{item.name}</Text>
                        {item.detail ? <Text style={styles.resultDetail} numberOfLines={2}>{item.detail}</Text> : null}
                        {item.source === 'org' ? (
                          <View style={[styles.tag, styles.tagOrg]}><Text style={[styles.tagText, styles.tagOrgText]}>{item.mine ? 'Your organisation' : 'Registered organisation'}</Text></View>
                        ) : null}
                        {item.similar || item.source === 'phone' ? (
                          <View style={[styles.tag, item.source === 'phone' && styles.tagPhone]}>
                            <Text style={[styles.tagText, item.source === 'phone' && styles.tagPhoneText]}>
                              {item.source === 'phone' ? 'Found by your phone’s maps' : 'Closest match · check the pin'}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      {me ? <Text style={styles.resultDist}>{distanceLabel(me, item)}</Text> : null}
                    </TouchableOpacity>
                  )}
                />
              ) : searchError ? (
                <Text style={styles.searchError}>{searchError}</Text>
              ) : (
                <Text style={styles.searchError}>Searching…</Text>
              )}
              {!searchedAll && query.trim().length >= 2 && !searching ? (
                <TouchableOpacity style={styles.moreRow} onPress={searchEverywhere}>
                  <Ionicons name="globe-outline" size={16} color={Brand.primary} />
                  <Text style={styles.moreText} numberOfLines={1}>Search everywhere for “{query.trim()}”</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {!showResults && LOC_MESSAGES[locStatus] ? (
            <View style={styles.locBanner}>
              <Ionicons name="navigate-circle-outline" size={18} color={Brand.warning} />
              <Text style={styles.locBannerText}>{LOC_MESSAGES[locStatus]}</Text>
            </View>
          ) : null}
        </View>

        <TouchableOpacity style={styles.myLocBtn} onPress={() => goToMyLocation()} accessibilityLabel="Go to my current location">
          {locStatus === 'locating' ? <ActivityIndicator size="small" color={Brand.primary} /> : <Ionicons name="locate" size={22} color={Brand.primary} />}
        </TouchableOpacity>
      </View>

      <View style={styles.sheet}>
        <View style={styles.placeRow}>
          <View style={styles.placeIcon}><Ionicons name="location" size={20} color={Brand.accent} /></View>
          <View style={{ flex: 1 }}>
            {lookingUp ? (
              <Text style={styles.placeDetail}>Finding the address…</Text>
            ) : place ? (
              <>
                <Text style={styles.placeName} numberOfLines={1}>{place.name}</Text>
                <Text style={styles.placeDetail} numberOfLines={2}>{place.detail || formatCoords(place.lat, place.lng)}</Text>
                {place.source === 'org' || place.source === 'notable' ? (
                  <View style={[styles.tag, place.source === 'org' ? styles.tagOrg : styles.tagPhone]}>
                    <Text style={[styles.tagText, place.source === 'org' ? styles.tagOrgText : styles.tagPhoneText]}>
                      {place.source === 'org' ? (place.mine ? 'Your organisation' : 'Registered organisation') : 'Well-known place nearby'}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : locStatus === 'locating' ? (
              <Text style={styles.placeDetail}>Finding your current location…</Text>
            ) : (
              <Text style={styles.placeDetail}>Search above, use your location, or drag the map so the pin sits on the venue.</Text>
            )}
          </View>
        </View>

        <TouchableOpacity style={styles.myLocWide} onPress={() => goToMyLocation()} disabled={locStatus === 'locating'} activeOpacity={0.85}>
          {locStatus === 'locating' ? <ActivityIndicator size="small" color={Brand.primary} /> : <Ionicons name="navigate" size={17} color={Brand.primary} />}
          <Text style={styles.myLocWideText}>{locStatus === 'locating' ? 'Finding your location…' : 'Use my current location'}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.confirmBtn, !canConfirm && { opacity: 0.5 }]} onPress={confirm} disabled={!canConfirm} activeOpacity={0.85}>
          <Ionicons name="checkmark-circle" size={20} color="#fff" />
          <Text style={styles.confirmText}>Use this location</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

export default function LocationPicker({ visible, initial, title = 'Pick the venue', onClose, onPick }) {
  return (
    <Modal visible={visible} animationType={isWeb ? 'fade' : 'slide'} transparent={isWeb} onRequestClose={onClose} statusBarTranslucent>
      {visible ? <PickerBody initial={initial} title={title} onClose={onClose} onPick={onPick} /> : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.canvas },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Brand.border },
  iconBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21 },
  headerTitle: { fontSize: 17, fontWeight: '800', color: Brand.text, marginLeft: 4 },
  mapWrap: { flex: 1, backgroundColor: '#E9EEF6', overflow: 'hidden' },
  map: { flex: 1, backgroundColor: '#E9EEF6' },
  mapLoading: { position: 'absolute', alignSelf: 'center', top: '45%', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.surface, paddingHorizontal: 14, paddingVertical: 10, borderRadius: Radius.pill, ...Shadow.md },
  mapLoadingText: { color: Brand.textMuted, fontWeight: '600' },
  mapOffline: { position: 'absolute', left: 24, right: 24, top: '30%', alignItems: 'center', backgroundColor: Brand.surface, borderRadius: Radius.lg, padding: 18, ...Shadow.md },
  mapOfflineTitle: { fontSize: 16, fontWeight: '800', color: Brand.text, marginTop: 6 },
  mapOfflineText: { fontSize: 13, color: Brand.textMuted, textAlign: 'center', marginTop: 4, lineHeight: 18 },
  retryBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Brand.primary, paddingHorizontal: 18, paddingVertical: 10, borderRadius: Radius.pill, marginTop: 12 },
  retryText: { color: '#fff', fontWeight: '700' },
  searchArea: { position: 'absolute', top: 12, left: 12, right: 12 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: Brand.surface, borderRadius: Radius.md, paddingHorizontal: 12, height: 48, borderWidth: 1, borderColor: Brand.border, ...Shadow.md },
  searchInput: { flex: 1, fontSize: 15.5, color: Brand.text, paddingVertical: 0 },
  results: { marginTop: 6, backgroundColor: Brand.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Brand.border, overflow: 'hidden', ...Shadow.md },
  resultRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: Brand.border },
  resultIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: Brand.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  resultName: { fontSize: 14.5, fontWeight: '700', color: Brand.text },
  resultDetail: { fontSize: 12.5, color: Brand.textSubtle, marginTop: 1, lineHeight: 17 },
  resultDist: { fontSize: 11.5, color: Brand.textSubtle, fontWeight: '700', marginLeft: 8 },
  tag: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 7, paddingVertical: 2, borderRadius: Radius.pill, backgroundColor: Brand.warningSoft },
  tagText: { fontSize: 10.5, fontWeight: '800', color: Brand.warning, letterSpacing: 0.2 },
  tagPhone: { backgroundColor: Brand.infoSoft },
  tagPhoneText: { color: Brand.info },
  tagOrg: { backgroundColor: Brand.successSoft },
  tagOrgText: { color: Brand.success },
  similarNote: { paddingHorizontal: 12, paddingVertical: 9, fontSize: 12, lineHeight: 17, color: Brand.text, backgroundColor: Brand.warningSoft },
  searchError: { padding: 14, color: Brand.textMuted, fontSize: 13.5, lineHeight: 19 },
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: Brand.primarySoft },
  moreText: { flex: 1, color: Brand.primary, fontWeight: '700', fontSize: 13.5 },
  locBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 6, backgroundColor: Brand.warningSoft, borderRadius: Radius.md, padding: 10 },
  locBannerText: { flex: 1, fontSize: 12.5, color: Brand.text, lineHeight: 17 },
  myLocBtn: { position: 'absolute', right: 14, bottom: 16, width: 50, height: 50, borderRadius: 25, backgroundColor: Brand.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Brand.border, ...Shadow.md },
  sheet: { padding: 16, paddingTop: 14, backgroundColor: Brand.surface, borderTopWidth: 1, borderTopColor: Brand.border },
  placeRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, marginBottom: 12 },
  placeIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: Brand.accentSoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  placeName: { fontSize: 16, fontWeight: '800', color: Brand.text },
  placeDetail: { fontSize: 13, color: Brand.textSubtle, marginTop: 2, lineHeight: 18 },
  myLocWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: Radius.md, backgroundColor: Brand.primarySoft, marginBottom: 10 },
  myLocWideText: { color: Brand.primary, fontWeight: '700', fontSize: 15 },
  confirmBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Brand.primary, paddingVertical: 15, borderRadius: Radius.md },
  confirmText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
