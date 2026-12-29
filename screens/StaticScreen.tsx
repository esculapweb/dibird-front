import { useRoute } from "@react-navigation/native";

import StaticPage from "../components/Static/StaticPage";

const StaticScreen = () => {
  const route = useRoute();

  return <StaticPage page={route.name as "Privacy" | "Terms"} />;
};

export default StaticScreen;
