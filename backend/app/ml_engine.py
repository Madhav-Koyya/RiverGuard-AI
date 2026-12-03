from typing import Dict, List, Optional, Tuple
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler


FEATURE_NAMES = [
    "dissolved_oxygen",
    "turbidity",
    "ph",
    "temperature",
    "conductivity",
]

NORMAL_BOUNDS = {
    "dissolved_oxygen": (6.8, 10.2, "mg/L"),
    "turbidity": (1.0, 12.0, "NTU"),
    "ph": (6.6, 8.2, "pH"),
    "temperature": (14.0, 25.0, "°C"),
    "conductivity": (140.0, 420.0, "µS/cm"),
}

RISK_LABELS = ["low", "moderate", "high", "critical"]


class RiverMLEngine:
    """
    Dual-model AI/ML Engine for RiverGuard AI:
      - Model A: Isolation Forest for unsupervised anomaly detection on normal baseline readings.
      - Model B: Random Forest Classifier for 4-tier pollution risk classification.

    Note: Both models are trained on reproducible synthetic river-basin data for this
    hackathon prototype. Synthetic training metrics do not prove real-world sensor accuracy.
    """

    def __init__(self, seed: int = 42):
        self.seed = seed
        self.scaler = StandardScaler()
        self.isolation_forest = IsolationForest(
            n_estimators=150,
            contamination=0.01,
            random_state=seed,
        )
        self.risk_classifier = RandomForestClassifier(
            n_estimators=180,
            max_depth=10,
            random_state=seed,
        )
        self.eval_metrics: Dict[str, float] = {}
        self.is_trained = False
        self.train()

    def _generate_normal_samples(self, n: int, rng: np.random.Generator) -> np.ndarray:
        do = rng.normal(8.4, 0.55, n).clip(6.8, 10.2)
        turb = rng.normal(5.5, 2.0, n).clip(1.0, 11.5)
        ph = rng.normal(7.4, 0.25, n).clip(6.6, 8.2)
        temp = rng.normal(20.8, 2.4, n).clip(14.0, 26.5)
        cond = rng.normal(275.0, 52.0, n).clip(150.0, 410.0)
        return np.column_stack([do, turb, ph, temp, cond])

    def _generate_labelled_risk_dataset(self, rng: np.random.Generator) -> Tuple[np.ndarray, np.ndarray]:
        """
        Generates labelled synthetic water quality samples across 4 risk tiers:
          - low: normal baseline river conditions
          - moderate: elevated turbidity / mild DO dip / minor pH shift
          - high: significant DO depletion, high turbidity, or chemical conductivity spike
          - critical: severe hypoxia, extreme turbidity/pH/conductivity shock
        """
        n_per_class = 400

        # Low risk
        x_low = self._generate_normal_samples(n_per_class, rng)
        y_low = np.zeros(n_per_class, dtype=int)

        # Moderate risk
        x_mod = np.column_stack([
            rng.normal(6.1, 0.45, n_per_class).clip(5.0, 7.2),
            rng.normal(22.0, 5.5, n_per_class).clip(12.0, 38.0),
            rng.normal(7.9, 0.45, n_per_class).clip(6.0, 8.8),
            rng.normal(22.5, 2.0, n_per_class).clip(16.0, 28.0),
            rng.normal(510.0, 70.0, n_per_class).clip(380.0, 680.0),
        ])
        y_mod = np.ones(n_per_class, dtype=int)

        # High risk
        x_high = np.column_stack([
            rng.normal(4.3, 0.55, n_per_class).clip(2.8, 5.4),
            rng.normal(58.0, 14.0, n_per_class).clip(35.0, 95.0),
            rng.choice([-1, 1], n_per_class) * rng.uniform(0.9, 1.6, n_per_class) + 7.3,
            rng.normal(25.5, 2.5, n_per_class).clip(18.0, 32.0),
            rng.normal(860.0, 120.0, n_per_class).clip(640.0, 1180.0),
        ])
        x_high[:, 2] = np.clip(x_high[:, 2], 4.5, 10.0)
        y_high = np.full(n_per_class, 2, dtype=int)

        # Critical risk
        x_crit = np.column_stack([
            rng.normal(2.2, 0.65, n_per_class).clip(0.4, 3.3),
            rng.normal(135.0, 30.0, n_per_class).clip(85.0, 260.0),
            rng.choice([-1, 1], n_per_class) * rng.uniform(1.8, 2.8, n_per_class) + 7.3,
            rng.normal(28.5, 3.0, n_per_class).clip(19.0, 38.0),
            rng.normal(1480.0, 220.0, n_per_class).clip(1100.0, 2400.0),
        ])
        x_crit[:, 2] = np.clip(x_crit[:, 2], 3.2, 11.2)
        y_crit = np.full(n_per_class, 3, dtype=int)

        X = np.vstack([x_low, x_mod, x_high, x_crit])
        y = np.concatenate([y_low, y_mod, y_high, y_crit])
        return X, y

    def train(self) -> None:
        rng = np.random.default_rng(self.seed)

        # Train Model A: Isolation Forest on normal baseline readings
        normal_X = self._generate_normal_samples(1200, rng)
        normal_X_scaled = self.scaler.fit_transform(normal_X)
        self.isolation_forest.fit(normal_X_scaled)

        # Train Model B: Random Forest on labelled synthetic dataset
        X_cls, y_cls = self._generate_labelled_risk_dataset(rng)
        X_train, X_test, y_train, y_test = train_test_split(
            X_cls, y_cls, test_size=0.25, random_state=self.seed, stratify=y_cls
        )
        self.risk_classifier.fit(X_train, y_train)
        y_pred = self.risk_classifier.predict(X_test)

        self.eval_metrics = {
            "synthetic_test_accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
            "synthetic_test_f1_macro": round(float(f1_score(y_test, y_pred, average="macro")), 4),
            "training_samples": int(len(X_train)),
            "test_samples": int(len(X_test)),
        }
        self.is_trained = True

    def detect_anomaly(
        self,
        dissolved_oxygen: float,
        turbidity: float,
        ph: float,
        temperature: float,
        conductivity: float,
        station_id: Optional[str] = None,
    ) -> Dict:
        features = np.array([[dissolved_oxygen, turbidity, ph, temperature, conductivity]])
        features_scaled = self.scaler.transform(features)

        pred = int(self.isolation_forest.predict(features_scaled)[0])  # -1 anomaly, 1 normal
        raw_score = float(self.isolation_forest.decision_function(features_scaled)[0])
        # Convert decision_function (higher = more normal) to 0..1 anomaly score (higher = more anomalous)
        anomaly_score = round(float(np.clip(0.5 - raw_score, 0.0, 1.0)), 4)

        abnormal_params: List[str] = []
        deviations: Dict[str, str] = {}
        values = {
            "dissolved_oxygen": dissolved_oxygen,
            "turbidity": turbidity,
            "ph": ph,
            "temperature": temperature,
            "conductivity": conductivity,
        }

        for param, val in values.items():
            low, high, unit = NORMAL_BOUNDS[param]
            if val < low:
                abnormal_params.append(param)
                deviations[param] = f"Below normal ({val:.2f} {unit} < {low} {unit})"
            elif val > high:
                abnormal_params.append(param)
                deviations[param] = f"Above normal ({val:.2f} {unit} > {high} {unit})"

        is_anomaly = pred == -1 or len(abnormal_params) >= 2
        if is_anomaly and anomaly_score < 0.55 and len(abnormal_params) >= 2:
            anomaly_score = round(max(anomaly_score, 0.62), 4)

        station_prefix = f"at {station_id} " if station_id else ""
        if is_anomaly:
            if abnormal_params:
                readable = ", ".join(p.replace("_", " ") for p in abnormal_params)
                explanation = (
                    f"Unusual sensor reading detected {station_prefix}(anomaly score {anomaly_score:.2f}). "
                    f"Out-of-range parameters: {readable}."
                )
            else:
                explanation = (
                    f"Multivariate anomaly detected {station_prefix}(anomaly score {anomaly_score:.2f}). "
                    "The combination of parameters deviates from the normal baseline distribution."
                )
        else:
            explanation = (
                f"Readings {station_prefix}are within expected normal river baseline "
                f"(anomaly score {anomaly_score:.2f})."
            )

        return {
            "is_anomaly": bool(is_anomaly),
            "anomaly_score": anomaly_score,
            "abnormal_parameters": abnormal_params,
            "parameter_deviations": deviations,
            "explanation": explanation,
        }

    def classify_risk(
        self,
        dissolved_oxygen: float,
        turbidity: float,
        ph: float,
        temperature: float,
        conductivity: float,
    ) -> Dict:
        features = np.array([[dissolved_oxygen, turbidity, ph, temperature, conductivity]])
        probs = self.risk_classifier.predict_proba(features)[0]
        pred_idx = int(np.argmax(probs))
        risk_level = RISK_LABELS[pred_idx]
        confidence = round(float(probs[pred_idx]), 4)
        prob_map = {RISK_LABELS[i]: round(float(probs[i]), 4) for i in range(len(RISK_LABELS))}

        anomaly_info = self.detect_anomaly(
            dissolved_oxygen, turbidity, ph, temperature, conductivity
        )

        if anomaly_info["is_anomaly"] and risk_level == "low":
            distinction_note = (
                "Anomalous reading flagged by Isolation Forest, but Random Forest classifies "
                "contamination risk as low — may indicate sensor drift or transient benign fluctuation "
                "rather than confirmed pollution."
            )
        elif risk_level in ("high", "critical"):
            distinction_note = (
                f"Confirmed {risk_level.upper()} contamination signature: multiple water-quality "
                "indicators align with hazardous pollution patterns rather than isolated sensor noise."
            )
        else:
            distinction_note = (
                "Unusual readings are evaluated separately from confirmed contamination risk using "
                "both unsupervised anomaly detection and supervised risk classification."
            )

        explanation = (
            f"Random Forest classifies current water quality as {risk_level.upper()} risk "
            f"({confidence * 100:.1f}% model confidence). {anomaly_info['explanation']}"
        )

        return {
            "risk_level": risk_level,
            "confidence": confidence,
            "probabilities": prob_map,
            "distinction_note": distinction_note,
            "explanation": explanation,
            "evaluation_metrics": self.eval_metrics,
        }

    def evaluate_batch(self, rows: List[Tuple[float, float, float, float, float]]) -> List[Dict]:
        """Vectorized batch anomaly + risk inference using the trained models."""
        if not rows:
            return []
        X = np.array(rows, dtype=float)
        X_scaled = self.scaler.transform(X)
        anom_preds = self.isolation_forest.predict(X_scaled)
        raw_scores = self.isolation_forest.decision_function(X_scaled)
        risk_probs = self.risk_classifier.predict_proba(X)

        results: List[Dict] = []
        for idx, (do, turb, ph, temp, cond) in enumerate(rows):
            anomaly_score = round(float(np.clip(0.5 - raw_scores[idx], 0.0, 1.0)), 4)
            out_of_range = 0
            for val, (low, high, _) in zip(
                (do, turb, ph, temp, cond),
                (
                    NORMAL_BOUNDS["dissolved_oxygen"],
                    NORMAL_BOUNDS["turbidity"],
                    NORMAL_BOUNDS["ph"],
                    NORMAL_BOUNDS["temperature"],
                    NORMAL_BOUNDS["conductivity"],
                ),
            ):
                if val < low or val > high:
                    out_of_range += 1
            is_anom = int(anom_preds[idx]) == -1 or out_of_range >= 2
            if is_anom and anomaly_score < 0.55 and out_of_range >= 2:
                anomaly_score = round(max(anomaly_score, 0.62), 4)
            pred_idx = int(np.argmax(risk_probs[idx]))
            results.append(
                {
                    "is_anomaly": bool(is_anom),
                    "anomaly_score": anomaly_score,
                    "risk_level": RISK_LABELS[pred_idx],
                }
            )
        return results


ml_engine = RiverMLEngine(seed=42)
