import { Tabs } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { fill, font, useGradients, usePalette, type IconName } from "../../components/ui";

const tabs: [string, string, IconName][] = [
  ["index", "Home", "home"],
  ["collections", "Collections", "bookmark"],
  ["places", "Places", "map-pin"],
  ["trips", "Trips", "navigation"],
  ["profile", "Settings", "user"],
];

export default function TabsLayout() {
  const c = usePalette();
  const g = useGradients();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: c.accent, tabBarInactiveTintColor: c.textFaint,
      tabBarLabelStyle: { fontFamily: font.medium, fontSize: 11 },
      sceneStyle: { backgroundColor: c.background }, animation: "shift",
      tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, ...fill(g.surface) },
    }}>
      {tabs.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarAccessibilityLabel: `${title} tab`, tabBarButtonTestID: `tab-${name}`, tabBarIcon: ({ color, size }) => <Feather name={icon} color={color} size={size - 2} /> }} />
      ))}
    </Tabs>
  );
}
