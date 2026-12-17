import { Tabs } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { font, usePalette, type IconName } from "../../components/ui";

const tabs: [string, string, IconName][] = [
  ["index", "Home", "home"],
  ["collections", "Collections", "bookmark"],
  ["map", "Map", "map"],
  ["trips", "Trips", "navigation"],
  ["profile", "Settings", "user"],
];

export default function TabsLayout() {
  const c = usePalette();
  return (
    <Tabs screenOptions={{
      headerShown: false, tabBarActiveTintColor: c.text, tabBarInactiveTintColor: c.textFaint,
      tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
      tabBarLabelStyle: { fontFamily: font.medium, fontSize: 11 },
      sceneStyle: { backgroundColor: c.background },
    }}>
      {tabs.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarAccessibilityLabel: `${title} tab`, tabBarButtonTestID: `tab-${name}`, tabBarIcon: ({ color, size }) => <Feather name={icon} color={color} size={size - 2} /> }} />
      ))}
    </Tabs>
  );
}
