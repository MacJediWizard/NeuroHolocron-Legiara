import { Trans } from "@lingui/react/macro";

export function BrandLogo() {
  return (
    <>
      <video
        src="/logo-animated.mp4"
        autoPlay
        muted
        loop
        playsInline
        width={152}
        height={152}
        className="rounded-3xl motion-reduce:hidden"
        data-rakazo-logo=""
      />
      <img
        src="/icon-512.png"
        alt=""
        width={152}
        height={152}
        className="hidden rounded-3xl motion-reduce:block"
      />
      <p className="mt-3 text-body text-muted-foreground">
        <Trans>by MacJediWizard</Trans>
      </p>
    </>
  );
}
