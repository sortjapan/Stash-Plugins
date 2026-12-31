import { h, Fragment, lib } from "./react";
import { GalleriesPage } from "./GalleriesPage";
import { ROUTE } from "./ui";

declare const PluginApi: any;

const Icon = PluginApi.components?.Icon;
const faImages = lib.FontAwesomeSolid?.faImages;
const RouterLink = lib.ReactRouterDOM?.Link;

PluginApi.register.route(ROUTE, GalleriesPage);

// Same markup Stash (and StashReels) use for main nav buttons.
const NavButton = () => {
  const className =
    "minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center btn btn-primary";
  const content = (
    <>
      {Icon && faImages ? (
        <Icon className="fa-icon nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0" icon={faImages} />
      ) : null}
      <span>Slideshows</span>
    </>
  );
  return (
    <div
      data-rb-event-key={ROUTE}
      className="col-4 col-sm-3 col-md-2 col-lg-auto nav-link"
      id="KenBurnsGalleriesButton"
    >
      {RouterLink ? (
        <RouterLink to={ROUTE} className={className}>{content}</RouterLink>
      ) : (
        <a href={ROUTE} className={className}>{content}</a>
      )}
    </div>
  );
};

// patch.before keeps Stash's React context chain intact (same approach as StashReels).
PluginApi.patch.before("MainNavBar.MenuItems", (props: any) => [
  {
    children: (
      <>
        {props.children}
        <NavButton />
      </>
    ),
  },
]);
