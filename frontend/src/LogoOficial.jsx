import FinanFlowMark from "./FinanFlowMark.jsx";
import "./logo-oficial.css";

// Logo oficial, sempre igual: F marinho/dourado, "Finan" marinho, "Flow" dourado e o slogan.
export default function LogoOficial({ size = 46 }) {
  return (
    <span className="ff-logo-oficial">
      <FinanFlowMark size={size} />
      <span className="ff-logo-texto"><strong>Finan<b>Flow</b></strong><small>Suas finanças em fluxo</small></span>
    </span>
  );
}
