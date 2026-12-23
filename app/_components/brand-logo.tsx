import { getImageProps } from "next/image";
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
  const file = (src: typeof logo) => {
    const { props } = getImageProps({ src, alt: "" });
    return props.srcSet ?? props.src;
  };
  const { props } = getImageProps({ src: theme === "light" ? darkText : lightText, alt: "ICEPik", loading });

  return (
    <picture className={className}>
      <source media="(forced-colors: active) and (prefers-color-scheme: light)" srcSet={file(darkText)} />
      <source media="(forced-colors: active) and (prefers-color-scheme: dark)" srcSet={file(lightText)} />
      {/* getImageProps gives the props; next/image has no <picture> of its own. */}
      <img {...props} alt="ICEPik" />
    </picture>
  );
}
