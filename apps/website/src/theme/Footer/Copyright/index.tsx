import React, { type ReactNode } from "react";
import Copyright from "@theme-original/Footer/Copyright";
import type CopyrightType from "@theme/Footer/Copyright";
import type { WrapperProps } from "@docusaurus/types";
import { useCopyrightYear } from "@site/src/utils/copyrightYear";

type Props = WrapperProps<typeof CopyrightType>;

/** Fills the `{year}` placeholder of themeConfig.footer.copyright with the current year. */
export default function CopyrightWrapper(props: Props): ReactNode {
  const year = useCopyrightYear();
  return <Copyright {...props} copyright={props.copyright.replace("{year}", String(year))} />;
}
