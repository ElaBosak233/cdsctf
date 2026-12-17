export type BasicGrantPolicy = "immediate" | "email_verification" | "manual";

export type PublicConfig = {
  meta?: {
    title?: string;
    description?: string;
    keywords?: Array<string>;
    highlight_banner?: string;
    footer?: string;
  };
  auth: {
    local_registration_enabled: boolean;
    basic_grant_policy: BasicGrantPolicy;
  };
  captcha?: {
    provider?: "none" | "pow" | "image" | "turnstile";
    difficulty?: number;
    turnstile?: {
      site_key?: string;
    };
  };
  email?: {
    enabled?: boolean;
    whitelist?: string[];
  };
  logo_hash?: string | null;
};

export type ClusterAccess = {
  traffic: "proxy" | "expose";
  public_entry: string | null;
};

export type AdminConfig = Omit<PublicConfig, "captcha" | "email"> & {
  cluster: ClusterAccess;
  captcha?: {
    provider?: "none" | "pow" | "image" | "turnstile";
    difficulty?: number;
    turnstile?: {
      url?: string;
      site_key?: string;
      secret_key?: string;
    };
  };
  email?: {
    enabled?: boolean;
    host?: string;
    port?: number;
    tls?: "starttls" | "tls" | "none";
    username?: string;
    whitelist?: Array<string>;
  };
};

export type UpdateConfigRequest = Partial<
  Omit<AdminConfig, "auth" | "email" | "logo_hash" | "cluster">
> & {
  cluster?: Partial<ClusterAccess>;
  auth?: Partial<AdminConfig["auth"]>;
  email?: NonNullable<AdminConfig["email"]> & { password?: string };
};

export type Version = {
  tag?: string;
  commit?: string;
};

export type Statistics = {
  users?: number;
  games?: number;
  challenges?: {
    total?: number;
    in_game?: number;
    standalone?: number;
  };
  submissions?: {
    total?: number;
    solved?: number;
  };
};
