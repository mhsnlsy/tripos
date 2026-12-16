import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { usePalette } from "../../components/ui";
const tabs = [
  ["index", "Home", "home-outline"],
  ["collections", "Collections", "bookmark-outline"],
  ["map", "Map", "map-outline"],
  ["trips", "Trips", "compass-outline"],
  ["profile", "Profile", "person-outline"],
] as const;
export default function TabsLayout() {
  const c = usePalette();
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.accent, tabBarInactiveTintColor: c.textMuted, tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border } }}>
      {tabs.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color, size }) => <Ionicons name={icon} color={color} size={size} /> }} />
      ))}
    </Tabs>
  );
}
