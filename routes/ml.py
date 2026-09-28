from flask import Blueprint, flash, redirect, render_template, url_for

from ml.predictor import build_ml_context
from routes.auth import login_required


ml_bp = Blueprint("ml", __name__)


@ml_bp.route("/ml")
@login_required
def ml_dashboard():
    return render_template("ml.html", ml_data=build_ml_context())


@ml_bp.post("/ml/reentrenar")
@login_required
def retrain():
    # Los modelos se recalculan al vuelo para mantener la app liviana y local.
    build_ml_context()
    flash("Modelos recalculados con los datos actuales.", "success")
    return redirect(url_for("ml.ml_dashboard"))

