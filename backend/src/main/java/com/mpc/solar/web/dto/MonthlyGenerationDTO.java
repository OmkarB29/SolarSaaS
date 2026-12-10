package com.mpc.solar.web.dto;

public class MonthlyGenerationDTO {
    private String month;
    private int monthIndex;
    private double generationKwh;
    private double percentage;
    private double irradianceKwhM2;

    public MonthlyGenerationDTO() {
    }

    public MonthlyGenerationDTO(String month, int monthIndex, double generationKwh, double percentage) {
        this(month, monthIndex, generationKwh, percentage, 0.0);
    }

    public MonthlyGenerationDTO(String month, int monthIndex, double generationKwh, double percentage, double irradianceKwhM2) {
        this.month = month;
        this.monthIndex = monthIndex;
        this.generationKwh = generationKwh;
        this.percentage = percentage;
        this.irradianceKwhM2 = irradianceKwhM2;
    }

    public String getMonth() {
        return month;
    }

    public void setMonth(String month) {
        this.month = month;
    }

    public int getMonthIndex() {
        return monthIndex;
    }

    public void setMonthIndex(int monthIndex) {
        this.monthIndex = monthIndex;
    }

    public double getGenerationKwh() {
        return generationKwh;
    }

    public void setGenerationKwh(double generationKwh) {
        this.generationKwh = generationKwh;
    }

    public double getPercentage() {
        return percentage;
    }

    public void setPercentage(double percentage) {
        this.percentage = percentage;
    }

    public double getIrradianceKwhM2() {
        return irradianceKwhM2;
    }

    public void setIrradianceKwhM2(double irradianceKwhM2) {
        this.irradianceKwhM2 = irradianceKwhM2;
    }
}
