import { useContext } from "react";
import { Link } from "react-router";
import { Image } from "@/components/ui/image";
import { DefaultLogo } from "@/components/widgets/default-logo";
import { useConfigStore } from "@/storages/config";
import { useGameStore } from "@/storages/game";
import { cn } from "@/utils";
import { Context } from "./context";

type TitleProps = Omit<React.ComponentProps<typeof Link>, "to"> & {};

function Title(props: TitleProps) {
  const { className, ...rest } = props;
  const { mode } = useContext(Context);
  const { currentGame } = useGameStore();
  const configStore = useConfigStore();
  const logoHash = configStore.config?.logo_hash;
  const logo = logoHash ? `/api/media?hash=${logoHash}` : "/logo.svg";

  const modeConfig = {
    game: {
      to: `/games/${currentGame?.id}`,
      src: currentGame?.icon_hash
        ? `/api/media?hash=${currentGame?.icon_hash}`
        : logo,
      title: currentGame?.title,
    },
    admin: {
      to: "/admin/platform",
      src: logo,
      title: configStore?.config?.meta?.title,
    },
    default: {
      to: "/",
      src: logo,
      title: configStore?.config?.meta?.title,
    },
  };

  const { to, src, title } = modeConfig[mode] || modeConfig.default;

  return (
    <Link
      className={cn([
        "flex",
        "gap-3",
        "items-center",
        "text-foreground",
        className,
      ])}
      to={to}
      {...rest}
    >
      <Image
        src={src}
        fallback={<DefaultLogo />}
        delay={0}
        glass={false}
        className={cn(["h-8", "min-w-8"])}
      />
      <h1
        className={cn([
          "text-xl",
          "font-semibold",
          "overflow-hidden",
          "text-ellipsis",
          "text-nowrap",
          "max-w-24",
          "sm:max-w-full",
        ])}
      >
        {title}
      </h1>
    </Link>
  );
}

export { Title };
