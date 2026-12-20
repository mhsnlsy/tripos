import { Tabs } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { fill, font, useGradients, usePalette, type IconName } from "../../components/ui";

// Four tabs for the one path through the app: share a post (Home), keep its places (Places), plan them (Trips).
// Collections live inside Places; their page stays reachable but has no tab of its own.
const tabs: [string, string, IconName][] = [
  ["index", "Ana sayfa", "home"],
  ["places", "Yerler", "map-pin"],
  ["trips", "Geziler", "navigation"],
  ["profile", "Profil", "user"],
];

export default function TabsLayout() {
  const c = usePalette();
  const g = useGradients();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: c.accent, tabBarInactiveTintColor: c.textFaint,
      tabBarLabelStyle: { fontFamily: font.medium, fontSize: 12 },
      sceneStyle: { backgroundColor: c.background }, animation: "shift",
      tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, ...fill(g.surface) },
    }}>
      {tabs.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarAccessibilityLabel: `${title} sekmesi`, tabBarButtonTestID: `tab-${name}`, tabBarIcon: ({ color, size }) => <Feather name={icon} color={color} size={size - 2} /> }} />
      ))}
      <Tabs.Screen name="collections" options={{ href: null, title: "Koleksiyonlar" }} />
    </Tabs>
  );
}
