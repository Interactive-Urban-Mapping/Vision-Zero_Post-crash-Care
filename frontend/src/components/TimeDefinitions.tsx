export function TimeDefinitions() {
  return <details className="scenario-group change-explanation">
    <summary>Time definitions &amp; units</summary>
    <p><strong>Recorded response time:</strong> historical incident response time values used in the study. The response time map averages these records within each grid.</p>
    <p><strong>Free-flow travel time:</strong> modeled road travel from a station to a grid under free-flow conditions.</p>
    <p><strong>Weighted average:</strong> each grid contributes according to its demand weight. Historical and user-defined travel averages use incident count × operational complexity (severity).</p>
    <p><strong>Units:</strong> time values in charts and attribute tables are in seconds (s or sec). Response time legend bands use minutes (min); response popups also show minutes and seconds.</p>
    <p><strong>Change and improvement:</strong> change = adjusted − existing, so a negative change means faster travel. Station “improvement” = existing − adjusted, so a positive improvement means faster travel.</p>
  </details>;
}
