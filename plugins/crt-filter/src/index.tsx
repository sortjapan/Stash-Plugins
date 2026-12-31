import { h, Fragment, lib } from "./react";
import { initOverlay } from "./overlay";
import { NAV_BUTTON_ID, toggle as togglePanel } from "./panel";
import { get, set } from "./store";

declare const PluginApi: any;

initOverlay();

// Ctrl+Alt+C switches the filter on/off from anywhere
window.addEventListener("keydown", (e) => {
  if (e.ctrlKey && e.altKey && e.key.toLowerCase() === "c") {
    set({ enabled: !get().enabled });
    e.preventDefault();
  }
});

// "CRT" button in the main menu (same markup as other Stash nav buttons)
const Icon = PluginApi.components?.Icon;
const faTv = lib.FontAwesomeSolid?.faTv;

PluginApi.patch.before("MainNavBar.MenuItems", (props: any) => [
  {
    children: (
      <>
        {props.children}
        <div data-rb-event-key="crt-filter" className="col-4 col-sm-3 col-md-2 col-lg-auto nav-link">
          <button
            type="button"
            id={NAV_BUTTON_ID}
            className="minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center btn btn-primary"
            onClick={() => togglePanel()}
          >
            {Icon && faTv ? (
              <Icon className="fa-icon nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0" icon={faTv} />
            ) : null}
            <span>CRT</span>
          </button>
        </div>
      </>
    ),
  },
]);
