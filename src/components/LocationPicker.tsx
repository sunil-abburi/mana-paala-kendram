import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII } from '../theme';
import { Language } from '../types';
import {
  AddressSuggestion,
  detectCurrentAddress,
  searchAddressSuggestions,
} from '../utils/locationService';

interface LocationPickerProps {
  lang: Language;
  street: string;
  landmark: string;
  pincode?: string;
  showPincode?: boolean;
  lat: number;
  lng: number;
  onChange: (next: {
    street: string;
    landmark: string;
    pincode?: string;
    lat: number;
    lng: number;
  }) => void;
  streetError?: string;
  landmarkError?: string;
  pincodeError?: string;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  lang,
  street,
  landmark,
  pincode = '',
  showPincode = false,
  lat,
  lng,
  onChange,
  streetError,
  landmarkError,
  pincodeError,
}) => {
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [detecting, setDetecting] = useState(false);

  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      const res = await searchAddressSuggestions(q);
      if (alive) {
        setSuggestions(res);
        setSearching(false);
      }
    }, 350);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [searchText]);

  const handleDetect = async () => {
    setDetecting(true);
    try {
      const res = await detectCurrentAddress();
      if (!res.ok || res.lat === undefined || res.lng === undefined) {
        Alert.alert(
          lang === 'te' ? 'లొకేషన్' : 'Location',
          res.error ?? 'Could not detect GPS.'
        );
        return;
      }
      onChange({
        street: res.street || street,
        landmark,
        pincode: res.pincode || pincode,
        lat: res.lat,
        lng: res.lng,
      });
      Alert.alert(
        lang === 'te' ? 'లొకేషన్ గుర్తించబడింది' : 'Location Detected',
        res.street
          ? `${res.street}${res.pincode ? ` (${res.pincode})` : ''}`
          : `GPS: ${res.lat}, ${res.lng}`
      );
    } finally {
      setDetecting(false);
    }
  };

  const handlePickSuggestion = (s: AddressSuggestion) => {
    setSearchText('');
    setSuggestions([]);
    onChange({
      street: s.street,
      landmark,
      pincode: s.pincode || pincode,
      lat: s.lat,
      lng: s.lng,
    });
  };

  return (
    <View style={styles.wrap}>
      <TouchableOpacity style={styles.detectBtn} onPress={handleDetect} disabled={detecting}>
        {detecting ? (
          <ActivityIndicator size="small" color={COLORS.white} />
        ) : (
          <Ionicons name="locate" size={18} color={COLORS.white} />
        )}
        <Text style={styles.detectBtnText}>
          {lang === 'te' ? 'ప్రస్తుత ఇంటి లొకేషన్ గుర్తించు (Auto-Detect)' : 'Use Current Location (Auto-Detect)'}
        </Text>
      </TouchableOpacity>

      <Text style={styles.label}>
        {lang === 'te' ? 'గ్రామం / ప్రాంతం వెతకండి (Suggestions)' : 'Search Area / Village (Suggestions)'}
      </Text>
      <View style={styles.searchRow}>
        <Ionicons name="search" size={16} color={COLORS.muted} />
        <TextInput
          style={styles.searchInput}
          value={searchText}
          onChangeText={setSearchText}
          placeholder={
            lang === 'te'
              ? 'ఉదా: ముప్పళ్ళ, నరసరావుపేట, 522408'
              : 'e.g. Muppalla, Arundalpet, 522408'
          }
          placeholderTextColor="#94A3B8"
        />
        {searching ? <ActivityIndicator size="small" color={COLORS.green} /> : null}
      </View>

      {suggestions.length > 0 ? (
        <View style={styles.dropdown}>
          {suggestions.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.suggestionRow}
              onPress={() => handlePickSuggestion(item)}
            >
              <Ionicons name="location-outline" size={16} color={COLORS.green} />
              <Text style={styles.suggestionText} numberOfLines={2}>
                {item.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {showPincode ? (
        <>
          <Text style={styles.label}>
            {lang === 'te' ? '6 అంకెల పిన్ కోడ్ *' : '6-Digit PIN Code *'}
          </Text>
          <TextInput
            style={styles.input}
            value={pincode}
            onChangeText={(val) => onChange({ street, landmark, pincode: val, lat, lng })}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="522408 or 522601"
            placeholderTextColor="#94A3B8"
          />
          {pincodeError ? <Text style={styles.err}>{pincodeError}</Text> : null}
        </>
      ) : null}

      <Text style={styles.label}>
        {lang === 'te' ? 'వీధి / గ్రామం (సవరించవచ్చు) *' : 'Street / Village (Editable) *'}
      </Text>
      <TextInput
        style={styles.input}
        value={street}
        onChangeText={(val) => onChange({ street: val, landmark, pincode, lat, lng })}
        placeholder={lang === 'te' ? 'గ్రామం / వీధి పేరు' : 'Street / Village name'}
        placeholderTextColor="#94A3B8"
      />
      {streetError ? <Text style={styles.err}>{streetError}</Text> : null}

      <Text style={styles.label}>
        {lang === 'te' ? 'ఇంటి గుర్తు / గేటు రంగు (Landmark) *' : 'Doorstep Landmark / Gate Color *'}
      </Text>
      <TextInput
        style={styles.input}
        value={landmark}
        onChangeText={(val) => onChange({ street, landmark: val, pincode, lat, lng })}
        placeholder={
          lang === 'te'
            ? 'ఉదా: రామాలయం దగ్గర, గ్రీన్ గేట్'
            : 'e.g. Near Ramalayam Temple, Green Gate'
        }
        placeholderTextColor="#94A3B8"
      />
      {landmarkError ? <Text style={styles.err}>{landmarkError}</Text> : null}

      <Text style={styles.gpsBadge}>
        GPS Pin: {lat.toFixed(5)}, {lng.toFixed(5)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: 6 },
  detectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.green,
    paddingVertical: 11,
    borderRadius: RADII.pill,
  },
  detectBtnText: { color: COLORS.white, fontSize: 13.5, fontWeight: '800' },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.slate, marginTop: 10, marginBottom: 4 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.green,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: COLORS.slate, padding: 0 },
  dropdown: {
    marginTop: 4,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionText: { flex: 1, fontSize: 12.5, color: COLORS.slate },
  input: {
    backgroundColor: COLORS.cream,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.slate,
  },
  err: { fontSize: 11.5, color: COLORS.red, fontWeight: '600', marginTop: 3 },
  gpsBadge: { fontSize: 11, color: COLORS.muted, marginTop: 6, fontWeight: '600' },
});
