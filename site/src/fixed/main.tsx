import "../index.css";
import { mount } from "../mount";
import { FixedPage } from "./FixedPage";

/** MPA entry for /fixed — one static HTML page, no router (see gen-check-pages.ts). */
mount(<FixedPage />);
