import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { io, type Socket } from 'socket.io-client';
import { api, clearSession, getToken, setSession, type User } from './src/api';
import { API_URL, WS_URL } from './src/config';

type Incident = {
  id: string;
  incidentNumber: string;
  title: string;
  description: string;
  type: string;
  severity: string;
  status: string;
  locationName?: string;
  latitude?: number | null;
  longitude?: number | null;
  createdAt: string;
  assignments?: Array<{ id: string; responderId?: string | null; status: string }>;
};

const Stack = createNativeStackNavigator();

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

function PrimaryButton({ title, onPress, danger, disabled }: { title: string; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[styles.button, danger && styles.danger, disabled && { opacity: 0.5 }]}>
      <Text style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
}

function MapViewLite({ lat, lng, label }: { lat: number; lng: number; label: string }) {
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#m{height:100%;margin:0}</style></head><body><div id="m"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><script>const m=L.map('m').setView([${lat},${lng}],15);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(m);L.marker([${lat},${lng}]).addTo(m).bindPopup(${JSON.stringify(label)});</script></body></html>`;
  return <WebView originWhitelist={['*']} source={{ html }} style={{ height: 220, borderRadius: 12 }} />;
}

function LoginScreen({ navigation, onAuthed }: { navigation: any; onAuthed: (user: User) => void }) {
  const [email, setEmail] = useState('citizen@resqnet.local');
  const [password, setPassword] = useState('Citizen123!');
  const [loading, setLoading] = useState(false);
  const submit = async () => {
    setLoading(true);
    try {
      const payload = await api<{ token: string; user: User }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      await setSession(payload.token, payload.user);
      onAuthed(payload.user);
    } catch (error) {
      Alert.alert('Sign-in failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setLoading(false);
    }
  };
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>ResQNet</Text>
      <Text style={styles.subtitle}>Citizen and responder Android access</Text>
      <TextInput autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="Email" style={styles.input} />
      <TextInput secureTextEntry value={password} onChangeText={setPassword} placeholder="Password" style={styles.input} />
      <PrimaryButton title={loading ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={loading} />
      <Pressable onPress={() => navigation.navigate('Register')}><Text style={styles.link}>Create citizen account</Text></Pressable>
    </SafeAreaView>
  );
}

function RegisterScreen({ onAuthed }: { onAuthed: (user: User) => void }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '' });
  const submit = async () => {
    try {
      const payload = await api<{ token: string; user: User }>('/auth/register', { method: 'POST', body: JSON.stringify(form) });
      await setSession(payload.token, payload.user);
      onAuthed(payload.user);
    } catch (error) {
      Alert.alert('Registration failed', error instanceof Error ? error.message : 'Try again.');
    }
  };
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>Citizen registration</Text>
      {(['firstName', 'lastName', 'email', 'phone', 'password'] as const).map((key) => (
        <TextInput
          key={key}
          secureTextEntry={key === 'password'}
          autoCapitalize={key === 'email' ? 'none' : 'words'}
          value={form[key]}
          onChangeText={(value) => setForm({ ...form, [key]: value })}
          placeholder={key}
          style={styles.input}
        />
      ))}
      <PrimaryButton title="Create account" onPress={submit} />
    </SafeAreaView>
  );
}

function CitizenHome({ navigation, user, onLogout }: { navigation: any; user: User; onLogout: () => void }) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [permissionNote, setPermissionNote] = useState('');
  const load = () => api<{ incidents: Incident[] }>('/incidents').then((payload) => setIncidents(payload.incidents)).catch(() => undefined);
  useEffect(() => { void load(); }, []);

  const sos = async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      setPermissionNote('Location permission denied. You can still file a manual report.');
      navigation.navigate('Report');
      return;
    }
    const position = await Location.getCurrentPositionAsync({});
    try {
      const payload = await api<{ incident: Incident }>('/incidents', {
        method: 'POST',
        body: JSON.stringify({
          title: 'SOS emergency',
          type: 'MEDICAL',
          description: 'One-tap SOS from the ResQNet Android app. Immediate assistance requested.',
          locationName: 'GPS SOS pin',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          numberPeopleAffected: 1,
          injuries: 1,
          hazards: 'unknown',
        }),
      });
      navigation.navigate('Incident', { id: payload.incident.id });
    } catch (error) {
      Alert.alert('SOS failed', error instanceof Error ? error.message : 'Try the full report form.');
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>Hello, {user.firstName}</Text>
      <PrimaryButton title="SOS" danger onPress={sos} />
      <PrimaryButton title="Report emergency" onPress={() => navigation.navigate('Report')} />
      <PrimaryButton title="Notifications" onPress={() => navigation.navigate('Alerts')} />
      <PrimaryButton title="Profile" onPress={() => navigation.navigate('Profile')} />
      {permissionNote ? <Text style={styles.note}>{permissionNote}</Text> : null}
      <Text style={styles.section}>Your reports</Text>
      <ScrollView>
        {incidents.map((incident) => (
          <Pressable key={incident.id} onPress={() => navigation.navigate('Incident', { id: incident.id })}>
            <Card>
              <Text style={styles.cardTitle}>{incident.incidentNumber} · {incident.status}</Text>
              <Text>{incident.title}</Text>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable onPress={onLogout}><Text style={styles.link}>Sign out</Text></Pressable>
    </SafeAreaView>
  );
}

function ReportScreen({ navigation }: { navigation: any }) {
  const [form, setForm] = useState({ title: '', type: 'FIRE', locationName: '', description: '', latitude: null as number | null, longitude: null as number | null });
  const [note, setNote] = useState('GPS optional. Denied permission still allows a manual report.');
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const incidentTypes = ['MEDICAL', 'FIRE', 'ROAD_ACCIDENT', 'CRIME', 'NATURAL_DISASTER', 'FLOOD', 'EARTHQUAKE', 'MISSING_PERSON', 'INFRASTRUCTURE_FAILURE', 'OTHER'];
  const capture = async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== 'granted') {
      setNote('Location denied. Enter an address instead.');
      return;
    }
    const position = await Location.getCurrentPositionAsync({});
    setForm((current) => ({ ...current, latitude: position.coords.latitude, longitude: position.coords.longitude }));
    setNote(`GPS ${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`);
  };
  const attach = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (permission.status !== 'granted') {
      const library = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (library.status !== 'granted') {
        Alert.alert('Permission denied', 'Camera and photo access were denied. Continue without media.');
        return;
      }
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.All, quality: 0.6 });
    if (result.canceled) return;
    const token = await getToken();
    const asset = result.assets[0];
    const type = asset.mimeType ?? (asset.uri.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');
    const name = asset.fileName ?? (type.startsWith('video/') ? 'evidence.mp4' : 'evidence.jpg');
    const body = new FormData();
    body.append('file', { uri: asset.uri, name, type } as never);
    const response = await fetch(`${API_URL}/files/upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message ?? 'Attachment upload failed.');
    if (payload.upload?.id) setMediaIds((current) => [...current, payload.upload.id]);
    Alert.alert('Attached', 'Media uploaded and will be linked after you submit.');
  };
  const submit = async () => {
    try {
      const payload = await api<{ incident: Incident }>('/incidents', { method: 'POST', body: JSON.stringify({ ...form, numberPeopleAffected: 1, mediaIds }) });
      navigation.replace('Incident', { id: payload.incident.id });
    } catch (error) {
      Alert.alert('Submit failed', error instanceof Error ? error.message : 'Try again.');
    }
  };
  return (
    <ScrollView style={styles.screen}>
      <Text style={styles.title}>Emergency report</Text>
      {(['title', 'locationName', 'description'] as const).map((key) => (
        <TextInput key={key} value={form[key]} onChangeText={(value) => setForm({ ...form, [key]: value })} placeholder={key} style={styles.input} multiline={key === 'description'} />
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {incidentTypes.map((type) => (
          <Pressable
            key={type}
            onPress={() => setForm({ ...form, type })}
            style={[styles.category, form.type === type && styles.categoryActive]}
          >
            <Text style={[styles.categoryText, form.type === type && { color: 'white' }]}>{type.replaceAll('_', ' ')}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.note}>{note}</Text>
      <PrimaryButton title="Use GPS" onPress={capture} />
      <PrimaryButton title="Attach photo or video" onPress={attach} />
      <PrimaryButton title="Submit report" danger onPress={submit} />
    </ScrollView>
  );
}

function IncidentScreen({ route, user }: { route: { params: { id: string } }; user: User }) {
  const [incident, setIncident] = useState<Incident | null>(null);
  const [note, setNote] = useState('');
  const load = () => api<{ incident: Incident }>(`/incidents/${route.params.id}`).then((payload) => setIncident(payload.incident));
  useEffect(() => { void load(); }, [route.params.id]);
  const act = async (action: string, status?: string) => {
    await api(`/incidents/${route.params.id}/assignment`, { method: 'PATCH', body: JSON.stringify({ action, status, note }) });
    load();
  };
  if (!incident) return <ActivityIndicator style={{ marginTop: 40 }} />;
  return (
    <ScrollView style={styles.screen}>
      <Text style={styles.title}>{incident.incidentNumber}</Text>
      <Text style={styles.subtitle}>{incident.status} · {incident.severity}</Text>
      <Text>{incident.description}</Text>
      {incident.latitude && incident.longitude ? <MapViewLite lat={incident.latitude} lng={incident.longitude} label={incident.incidentNumber} /> : null}
      {user.role === 'RESPONDER' ? (
        <View>
          <PrimaryButton title="Accept" onPress={() => act('accept')} />
          <PrimaryButton title="Reject" onPress={() => act('reject')} />
          {['EN_ROUTE', 'ARRIVED', 'IN_PROGRESS', 'RESOLVED'].map((status) => (
            <PrimaryButton key={status} title={status.replace('_', ' ')} onPress={() => act('status', status)} />
          ))}
          <TextInput value={note} onChangeText={setNote} placeholder="Incident note" style={styles.input} />
          <PrimaryButton
            title="Add note"
            onPress={() => {
              void api(`/incidents/${incident.id}/notes`, { method: 'POST', body: JSON.stringify({ content: note || 'Field update' }) }).then(() => {
                setNote('');
                void load();
              });
            }}
          />
        </View>
      ) : null}
    </ScrollView>
  );
}

function ResponderHome({ navigation, user, onLogout }: { navigation: any; user: User; onLogout: () => void }) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const load = () => api<{ incidents: Incident[] }>('/incidents').then((payload) => setIncidents(payload.incidents));
  useEffect(() => {
    void load();
    const share = async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') return;
      const position = await Location.getCurrentPositionAsync({});
      await api('/responders/me/location', {
        method: 'PATCH',
        body: JSON.stringify({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      }).catch(() => undefined);
    };
    timer.current = setInterval(() => void share(), 20000);
    void share();
    return () => { if (timer.current) clearInterval(timer.current); };
  }, []);
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>Responder {user.firstName}</Text>
      <Text style={styles.note}>Live GPS is shared with dispatch while this screen is open and location permission is granted.</Text>
      <ScrollView>
        {incidents.map((incident) => (
          <Pressable key={incident.id} onPress={() => navigation.navigate('Incident', { id: incident.id })}>
            <Card>
              <Text style={styles.cardTitle}>{incident.incidentNumber}</Text>
              <Text>{incident.title}</Text>
              <Text>{incident.status}</Text>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
      <PrimaryButton title="Notifications" onPress={() => navigation.navigate('Alerts')} />
      <Pressable onPress={onLogout}><Text style={styles.link}>Sign out</Text></Pressable>
    </SafeAreaView>
  );
}

function AlertsScreen() {
  const [items, setItems] = useState<Array<{ id: string; title: string; message: string }>>([]);
  useEffect(() => {
    api<{ notifications: Array<{ id: string; title: string; message: string }> }>('/notifications').then((payload) => setItems(payload.notifications)).catch(() => undefined);
  }, []);
  return (
    <ScrollView style={styles.screen}>
      <Text style={styles.title}>Notifications</Text>
      {items.map((item) => (
        <Card key={item.id}><Text style={styles.cardTitle}>{item.title}</Text><Text>{item.message}</Text></Card>
      ))}
    </ScrollView>
  );
}

function ProfileScreen({ user }: { user: User }) {
  const [phone, setPhone] = useState(user.phone ?? '');
  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>{user.firstName} {user.lastName}</Text>
      <Text>{user.email}</Text>
      <TextInput value={phone} onChangeText={setPhone} placeholder="Phone" style={styles.input} />
      <PrimaryButton title="Save profile" onPress={() => api('/auth/me', { method: 'PATCH', body: JSON.stringify({ phone }) }).then(() => Alert.alert('Saved'))} />
    </SafeAreaView>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const socket = useRef<Socket | null>(null);

  useEffect(() => {
    void (async () => {
      const token = await getToken();
      if (token) {
        try {
          const payload = await api<{ user: User }>('/auth/me');
          setUser(payload.user);
        } catch {
          await clearSession();
        }
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      const token = await getToken();
      socket.current = io(WS_URL, { auth: { token } });
      socket.current.on('notification:new', (payload: { title?: string; message?: string }) => {
        void Notifications.scheduleNotificationAsync({
          content: { title: payload.title ?? 'ResQNet', body: payload.message ?? 'Update received' },
          trigger: null,
        });
      });
      const permission = await Notifications.requestPermissionsAsync();
      if (permission.status === 'granted') {
        const device = await Notifications.getExpoPushTokenAsync().catch(() => null);
        if (device?.data) await api('/auth/device-token', { method: 'POST', body: JSON.stringify({ token: device.data, platform: 'android' }) }).catch(() => undefined);
      }
    })();
    return () => { socket.current?.disconnect(); };
  }, [user]);

  const logout = async () => {
    await clearSession();
    setUser(null);
  };

  const screens = useMemo(() => {
    if (!user) {
      return (
        <>
          <Stack.Screen name="Login">{(props) => <LoginScreen {...props} onAuthed={setUser} />}</Stack.Screen>
          <Stack.Screen name="Register">{() => <RegisterScreen onAuthed={setUser} />}</Stack.Screen>
        </>
      );
    }
    if (user.role === 'RESPONDER') {
      return (
        <>
          <Stack.Screen name="Home" options={{ title: 'Responder' }}>{(props) => <ResponderHome {...props} user={user} onLogout={logout} />}</Stack.Screen>
          <Stack.Screen name="Incident">{(props) => <IncidentScreen {...props} user={user} />}</Stack.Screen>
          <Stack.Screen name="Alerts" component={AlertsScreen} />
        </>
      );
    }
    return (
      <>
        <Stack.Screen name="Home" options={{ title: 'Citizen' }}>{(props) => <CitizenHome {...props} user={user} onLogout={logout} />}</Stack.Screen>
        <Stack.Screen name="Report" component={ReportScreen} />
        <Stack.Screen name="Incident">{(props) => <IncidentScreen {...props} user={user} />}</Stack.Screen>
        <Stack.Screen name="Alerts" component={AlertsScreen} />
        <Stack.Screen name="Profile">{() => <ProfileScreen user={user} />}</Stack.Screen>
      </>
    );
  }, [user]);

  if (!ready) return <ActivityIndicator style={{ flex: 1 }} />;

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator>{screens}</Stack.Navigator>
      </NavigationContainer>
      <StatusBar style="light" />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0f172a', padding: 16 },
  title: { color: 'white', fontSize: 28, fontWeight: '800', marginBottom: 8 },
  subtitle: { color: '#94a3b8', marginBottom: 16 },
  input: { backgroundColor: '#1e293b', color: 'white', borderRadius: 12, padding: 12, marginBottom: 10 },
  button: { backgroundColor: '#0284c7', borderRadius: 12, padding: 14, marginBottom: 10, alignItems: 'center' },
  danger: { backgroundColor: '#dc2626' },
  buttonText: { color: 'white', fontWeight: '700' },
  link: { color: '#7dd3fc', textAlign: 'center', marginVertical: 12 },
  card: { backgroundColor: '#1e293b', padding: 14, borderRadius: 12, marginBottom: 10 },
  cardTitle: { color: 'white', fontWeight: '700', marginBottom: 4 },
  section: { color: 'white', fontSize: 18, fontWeight: '700', marginVertical: 12 },
  note: { color: '#cbd5e1', marginBottom: 12 },
  category: { borderRadius: 999, borderWidth: 1, borderColor: '#475569', paddingHorizontal: 10, paddingVertical: 7 },
  categoryActive: { backgroundColor: '#0284c7', borderColor: '#0284c7' },
  categoryText: { color: '#cbd5e1', fontSize: 12, fontWeight: '600' },
});
