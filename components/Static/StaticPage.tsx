import {
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import RenderHtml from "react-native-render-html";
import { useTranslation } from "react-i18next";

import Layout from "../ui/Layout";
import ErrorOverlay from "../Error/ErrorOverlay";
import { fetchPage } from "../../util/fetches";
import { htmlBaseStyle, htmlTagsStyles } from "../../util/htmlStyles";
import { htmlRenderers } from "../ui/HtmlImage";
import { StaleTime } from "../../constants/staleTime";
import { useLanguage } from "../../store/language-context";
import { useTheme } from "../../store/theme-context";
import { useContentWidth } from "../../hooks/useContentWidth";

const H_PAD = 16;

/**
 * A legal text from the site. Apart from StaticScreen because the analytics
 * question shows the policy before there is a navigator (and so no route).
 */
const StaticPage = ({ page }: { page: "Privacy" | "Terms" }) => {
  const { Colors } = useTheme();
  const width = useContentWidth();
  const styles = stylesFn();
  const { language } = useLanguage();
  const { t } = useTranslation();

  const slugs: Record<string, string> = {
    Privacy: "privacy",
    Terms: "terms",
  };

  const { data, isLoading, isError, isRefetching, error, refetch } = useQuery({
    queryKey: ["Page", page, language],
    queryFn: () => fetchPage(slugs?.[page]),
    enabled: !!page,
    staleTime: StaleTime.ONE_DAY,
  });

  // isError can be set by a failed background refetch even when cached data
  // is still showing (see fetchPage's cache fallback) — only show the
  // full-screen error when there's truly nothing to render.
  if (isError && !data)
    return (
      <ErrorOverlay
        title={t("page_unavailable")}
        message={error.message}
        onPress={async () => {
          await refetch();
        }}
        logo
      />
    );

  if (isLoading)
    return <ActivityIndicator testID="static-loading" size="large" style={styles.loader} />;

  if (!data) return null;

  return (
    <Layout
      withScroll={true}
      onRefresh={refetch}
      isRefreshing={isRefetching}
      style={styles.base}
      contentContainerStyle={styles.content}
    >
      <RenderHtml
        contentWidth={width - 32}
        source={{ html: data }}
        baseStyle={htmlBaseStyle(Colors)}
        tagsStyles={htmlTagsStyles(Colors)}
        renderers={htmlRenderers}
      />
    </Layout>
  );
};

export default StaticPage;

const stylesFn = () =>
  StyleSheet.create({
    base: {
      paddingHorizontal: H_PAD,
      paddingTop: H_PAD,
    },
    content: {
      // The home-indicator / nav-bar inset comes from Layout's spacer.
      paddingBottom: 24,
    },
    loader: {
      flex: 1,
    },
  });
