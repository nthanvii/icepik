import { useTheme } from "@/lib/theme";
import logo from "../../public/brand/icepik-logo.svg";
import logoDarkText from "../../public/brand/icepik-logo-dark-text.svg";
import logoTall from "../../public/brand/icepik-logo-tall.svg";
import logoTallDarkText from "../../public/brand/icepik-logo-tall-dark-text.svg";

// The ICEPik logo: light lettering in dark mode, dark lettering in light
// mode. In high contrast mode the device's own colours take over the app's
// surfaces, so there the logo follows the device instead.
//
// "wide" has the cube with the words on its right; "tall" has the cube above
// the words. A hidden image with loading="lazy" is not downloaded.
export function BrandLogo({
  className,
  variant = "wide",
  loading = "eager",
}: {
  className: string;
  variant?: "wide" | "tall";
  loading?: "eager" | "lazy";
}) {
  const tall = variant === "tall";
  const theme = useTheme();
  const lightText = tall ? logoTall : logo;
  const darkText = tall ? logoTallDarkText : logoDarkText;
  const shown = theme === "light" ? darkText : lightText;

  return (
    <picture className={className}>
      <source media="(forced-colors: active) and (prefers-color-scheme: light)" srcSet={darkText.src} />
      <source media="(forced-colors: active) and (prefers-color-scheme: dark)" srcSet={lightText.src} />
      {/* No next/image: it leaves an SVG as it is, and its code would be
          downloaded for nothing. Transparent text, so that nothing shows in
          place of a logo that couldn't load. */}
      <img
        src={shown.src}
        width={shown.width}
        height={shown.height}
        loading={loading}
        decoding="async"
        alt="ICEPik"
        style={{ color: "transparent" }}
      />
    </picture>
  );
}
